from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db import transaction
from django.shortcuts import get_object_or_404
from .models import *
from .serializers import *

class TeamViewSet(viewsets.ModelViewSet):
    queryset = Team.objects.all()
    serializer_class = TeamSerializer

class PlayerViewSet(viewsets.ModelViewSet):
    queryset = Player.objects.all()
    serializer_class = PlayerSerializer
    
    def get_queryset(self):
        queryset = Player.objects.all()
        team_id = self.request.query_params.get('team_id')
        if team_id:
            queryset = queryset.filter(team_id=team_id)
        return queryset

class MatchViewSet(viewsets.ModelViewSet):
    queryset = Match.objects.all()
    
    def get_serializer_class(self):
        if self.action == 'create':
            return MatchCreateSerializer
        return MatchSerializer
    
    @action(detail=True, methods=['post'])
    def set_toss(self, request, pk=None):
        match = self.get_object()
        serializer = TossSerializer(data=request.data)
        
        if serializer.is_valid():
            toss_winner = serializer.validated_data['toss_winner']
            toss_decision = serializer.validated_data['toss_decision']
            
            if toss_winner not in [match.team1, match.team2]:
                return Response(
                    {'error': 'Toss winner must be one of the playing teams'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            match.toss_winner = toss_winner
            match.toss_decision = toss_decision
            match.status = 'inning1'
            match.save()
            
            # Create first inning
            batting_team = toss_winner if toss_decision == 'bat' else match.team2
            bowling_team = match.team2 if batting_team == match.team1 else match.team1
            
            inning = Inning.objects.create(
                match=match,
                inning_number=1,
                batting_team=batting_team,
                bowling_team=bowling_team,
                striker=batting_team.players.first(),
                non_striker=batting_team.players.exclude(id=batting_team.players.first().id).first(),
                current_bowler=bowling_team.players.filter(role__in=['bowler', 'allrounder']).first()
            )
            
            # Initialize batting records
            for player in batting_team.players.all():
                BattingRecord.objects.create(inning=inning, player=player)
            
            # Initialize bowling records
            for player in bowling_team.players.all():
                BowlingRecord.objects.create(inning=inning, player=player)
            
            return Response(MatchSerializer(match).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def add_ball(self, request, pk=None):
        match = self.get_object()
        inning_number = request.data.get('inning_number', 1)
        over_number = request.data.get('over_number')
        ball_data = request.data.get('ball')
        
        if not over_number or not ball_data:
            return Response(
                {'error': 'over_number and ball data are required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            with transaction.atomic():
                inning = get_object_or_404(Inning, match=match, inning_number=inning_number)
                
                # Get or create over
                over, created = Over.objects.get_or_create(
                    inning=inning,
                    over_number=over_number,
                    defaults={'bowler_id': ball_data.get('bowler')}
                )
                
                if not created and over.is_completed:
                    return Response(
                        {'error': 'Over is already completed'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                
                # Create ball
                ball_serializer = BallDataSerializer(data=ball_data)
                if ball_serializer.is_valid():
                    ball = ball_serializer.save(over=over)
                    
                    # Update inning totals
                    inning.total_runs += ball.runs + ball.extra_runs
                    inning.extras += ball.extra_runs
                    
                    if ball.is_wicket:
                        inning.wickets += 1
                    
                    # Update over totals
                    over.total_runs += ball.runs + ball.extra_runs
                    over.extras += ball.extra_runs
                    if ball.is_wicket:
                        over.wickets += 1
                    
                    # Update batting record
                    batting_record = BattingRecord.objects.get(inning=inning, player=ball.batsman)
                    batting_record.runs += ball.runs
                    batting_record.balls_faced += 1
                    if ball.runs == 4:
                        batting_record.fours += 1
                    elif ball.runs == 6:
                        batting_record.sixes += 1
                    if ball.is_wicket and ball.dismissed_batsman == ball.batsman:
                        batting_record.is_out = True
                        batting_record.dismissal_type = ball.wicket_type
                        batting_record.bowler = over.bowler
                        if ball.fielder:
                            batting_record.fielder = ball.fielder
                    batting_record.save()
                    
                    # Update bowling record
                    bowling_record = BowlingRecord.objects.get(inning=inning, player=over.bowler)
                    bowling_record.runs_conceded += ball.runs + ball.extra_runs
                    if ball.is_extra:
                        if ball.extra_type == 'wide':
                            bowling_record.wides += 1
                        elif ball.extra_type == 'noball':
                            bowling_record.no_balls += 1
                    if ball.is_wicket and ball.wicket_type != 'run_out':
                        bowling_record.wickets += 1
                    
                    # Handle over completion
                    if not ball.is_extra:  # Extras don't count as balls
                        inning.current_ball += 1
                        if inning.current_ball > 6:
                            inning.current_over += 1
                            inning.current_ball = 0
                            over.is_completed = True
                            
                            # Rotate strikers at end of over
                            inning.striker, inning.non_striker = inning.non_striker, inning.striker
                    
                    # Handle striker rotation for odd runs
                    if ball.runs % 2 == 1 and not ball.is_extra:
                        inning.striker, inning.non_striker = inning.non_striker, inning.striker
                    
                    # Check if inning is completed
                    if inning.wickets >= 10 or inning.current_over >= match.overs_per_innings:
                        inning.is_completed = True
                        inning.total_overs = inning.current_over + (inning.current_ball / 10)
                        
                        # Start second inning if first inning completed
                        if inning.inning_number == 1 and match.status == 'inning1':
                            match.status = 'inning2'
                            
                            # Create second inning
                            batting_team = inning.bowling_team
                            bowling_team = inning.batting_team
                            
                            inning2 = Inning.objects.create(
                                match=match,
                                inning_number=2,
                                batting_team=batting_team,
                                bowling_team=bowling_team,
                                striker=batting_team.players.first(),
                                non_striker=batting_team.players.exclude(id=batting_team.players.first().id).first(),
                                current_bowler=bowling_team.players.filter(role__in=['bowler', 'allrounder']).first()
                            )
                            
                            # Initialize records for second inning
                            for player in batting_team.players.all():
                                BattingRecord.objects.create(inning=inning2, player=player)
                            for player in bowling_team.players.all():
                                BowlingRecord.objects.create(inning=inning2, player=player)
                    
                    inning.save()
                    over.save()
                    bowling_record.save()
                    
                    return Response(BallSerializer(ball).data)
                else:
                    return Response(ball_serializer.errors, status=status.HTTP_400_BAD_REQUEST)
                    
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def complete_match(self, request, pk=None):
        match = self.get_object()
        serializer = MatchResultSerializer(data=request.data)
        
        if serializer.is_valid():
            match.result = serializer.validated_data['result']
            match.winning_team = serializer.validated_data.get('winning_team')
            match.win_margin = serializer.validated_data.get('win_margin', '')
            match.status = 'completed'
            match.save()
            
            return Response(MatchSerializer(match).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['get'])
    def scorecard(self, request, pk=None):
        match = self.get_object()
        innings = match.innings.all()
        
        data = {
            'match_info': MatchSerializer(match).data,
            'innings': []
        }
        
        for inning in innings:
            inning_data = InningSerializer(inning).data
            inning_data['batting_summary'] = BattingRecordSerializer(
                inning.batting_records.all(), many=True
            ).data
            inning_data['bowling_summary'] = BowlingRecordSerializer(
                inning.bowling_records.all(), many=True
            ).data
            data['innings'].append(inning_data)
        
        return Response(data)

class InningViewSet(viewsets.ModelViewSet):
    queryset = Inning.objects.all()
    serializer_class = InningSerializer
    
    def get_queryset(self):
        queryset = Inning.objects.all()
        match_id = self.request.query_params.get('match_id')
        if match_id:
            queryset = queryset.filter(match_id=match_id)
        return queryset