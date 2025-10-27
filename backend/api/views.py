from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.db.models import Sum, Avg, Count, Q
from .models import *
from .serializers import *

class TeamViewSet(viewsets.ModelViewSet):
    queryset = Team.objects.all()
    serializer_class = TeamSerializer
    authentication_classes = []
    permission_classes = []
    
    @action(detail=True, methods=['get'])
    def statistics(self, request, pk=None):
        """Get team statistics"""
        team = self.get_object()
        
        total_matches = Match.objects.filter(
            Q(team1=team) | Q(team2=team),
            status='completed'
        ).count()
        
        wins = Match.objects.filter(winning_team=team).count()
        
        return Response({
            'team_name': team.name,
            'total_matches': total_matches,
            'wins': wins,
            'losses': total_matches - wins,
            'win_percentage': round((wins / total_matches * 100) if total_matches > 0 else 0, 2)
        })

class PlayerViewSet(viewsets.ModelViewSet):
    queryset = Player.objects.all()
    serializer_class = PlayerSerializer
    authentication_classes = []
    permission_classes = []
    
    def get_queryset(self):
        queryset = Player.objects.all()
        team_id = self.request.query_params.get('team_id')
        role = self.request.query_params.get('role')
        
        if team_id:
            queryset = queryset.filter(team_id=team_id)
        if role:
            queryset = queryset.filter(role=role)
        
        return queryset
    
    @action(detail=True, methods=['get'])
    def career_stats(self, request, pk=None):
        """Get player career statistics"""
        player = self.get_object()
        
        batting_stats = BattingRecord.objects.filter(player=player).aggregate(
            total_runs=Sum('runs'),
            total_balls=Sum('balls_faced'),
            total_fours=Sum('fours'),
            total_sixes=Sum('sixes'),
            innings_played=Count('id'),
            times_out=Count('id', filter=Q(is_out=True))
        )
        
        bowling_stats = BowlingRecord.objects.filter(player=player).aggregate(
            total_wickets=Sum('wickets'),
            total_runs_conceded=Sum('runs_conceded'),
            total_overs=Sum('overs_bowled'),
            total_maidens=Sum('maidens')
        )
        
        avg = 0
        if batting_stats['times_out'] and batting_stats['times_out'] > 0:
            avg = round(batting_stats['total_runs'] / batting_stats['times_out'], 2)
        
        sr = 0
        if batting_stats['total_balls'] and batting_stats['total_balls'] > 0:
            sr = round((batting_stats['total_runs'] / batting_stats['total_balls']) * 100, 2)
        
        return Response({
            'player_name': player.display_name,
            'batting': {
                'innings': batting_stats['innings_played'],
                'runs': batting_stats['total_runs'] or 0,
                'balls': batting_stats['total_balls'] or 0,
                'average': avg,
                'strike_rate': sr,
                'fours': batting_stats['total_fours'] or 0,
                'sixes': batting_stats['total_sixes'] or 0
            },
            'bowling': {
                'wickets': bowling_stats['total_wickets'] or 0,
                'runs_conceded': bowling_stats['total_runs_conceded'] or 0,
                'overs': bowling_stats['total_overs'] or 0,
                'maidens': bowling_stats['total_maidens'] or 0,
                'economy': round(bowling_stats['total_runs_conceded'] / bowling_stats['total_overs'], 2) if bowling_stats['total_overs'] else 0
            }
        })

class MatchViewSet(viewsets.ModelViewSet):
    queryset = Match.objects.all()
    authentication_classes = []
    permission_classes = []
    
    def get_serializer_class(self):
        if self.action == 'create':
            return MatchCreateSerializer
        elif self.action == 'list':
            return MatchListSerializer
        return MatchSerializer
    
    @action(detail=True, methods=['post'])
    def set_toss(self, request, pk=None):
        """Set toss result and initialize first inning"""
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
            
            with transaction.atomic():
                match.toss_winner = toss_winner
                match.toss_decision = toss_decision
                match.status = 'inning1'
                match.save()
                
                # Determine batting and bowling teams
                if toss_decision == 'bat':
                    batting_team = toss_winner
                    bowling_team = match.team2 if toss_winner == match.team1 else match.team1
                else:
                    bowling_team = toss_winner
                    batting_team = match.team2 if toss_winner == match.team1 else match.team1
                
                # Create first inning
                inning, created = Inning.objects.get_or_create(
                    match=match,
                    inning_number=1,
                    defaults={
                        'batting_team': batting_team,
                        'bowling_team': bowling_team,
                    }
                )
                
                if not created:
                    inning.batting_team = batting_team
                    inning.bowling_team = bowling_team
                    inning.save()
                
                # Initialize batting records
                for idx, player in enumerate(batting_team.players.all()[:11], 1):
                    BattingRecord.objects.get_or_create(
                        inning=inning, 
                        player=player,
                        defaults={'batting_position': idx}
                    )
                
                # Initialize bowling records
                for player in bowling_team.players.all()[:11]:
                    BowlingRecord.objects.get_or_create(inning=inning, player=player)
                
                # Create first over
                first_bowler = bowling_team.players.filter(
                    role__in=['bowler', 'allrounder']
                ).first()
                
                Over.objects.get_or_create(
                    inning=inning,
                    over_number=1,
                    defaults={'bowler': first_bowler}
                )

            return Response(MatchSerializer(match).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def update_players(self, request, pk=None):
        """Update current players (striker, non-striker, bowler)"""
        match = self.get_object()
        inning_number = request.data.get('inning_number', 1)
        
        try:
            inning = Inning.objects.get(match=match, inning_number=inning_number)
            
            if request.data.get('striker'):
                inning.striker_id = request.data['striker']
            if request.data.get('non_striker'):
                inning.non_striker_id = request.data['non_striker']
            if request.data.get('current_bowler'):
                inning.current_bowler_id = request.data['current_bowler']
            
            inning.save()
            return Response(InningSerializer(inning).data)
        except Inning.DoesNotExist:
            return Response({'error': 'Inning not found'}, status=status.HTTP_404_NOT_FOUND)
    
    @action(detail=True, methods=['post'])
    def add_ball(self, request, pk=None):
        """Add a ball to the match"""
        match = self.get_object()
        inning_number = request.data.get('inning_number', 1)
        over_number = request.data.get('over_number')
        ball_data = request.data.get('ball')
        commentary_text = request.data.get('commentary', '')

        if not over_number or not ball_data:
            return Response(
                {'error': 'over_number and ball data are required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            with transaction.atomic():
                inning = get_object_or_404(Inning, match=match, inning_number=inning_number)

                if inning.is_completed:
                    return Response(
                        {'error': 'Inning is already completed'},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                # Get or create over
                over, created = Over.objects.get_or_create(
                    inning=inning,
                    over_number=over_number,
                    defaults={'bowler_id': ball_data.get('bowler') or inning.current_bowler_id}
                )

                # If over exists and is completed, move to next over
                if not created and over.is_completed:
                    next_over_number = over_number + 1
                    if next_over_number > match.overs_per_innings:
                        return Response(
                            {'error': 'Maximum overs reached for this inning'},
                            status=status.HTTP_400_BAD_REQUEST
                        )
                    
                    over, created = Over.objects.get_or_create(
                        inning=inning,
                        over_number=next_over_number,
                        defaults={'bowler_id': ball_data.get('bowler') or inning.current_bowler_id}
                    )
                    over_number = next_over_number

                # Create ball
                ball_serializer = BallDataSerializer(data=ball_data)
                if ball_serializer.is_valid():
                    ball = ball_serializer.save(over=over)
                    
                    # Add commentary if provided
                    if commentary_text:
                        Commentary.objects.create(ball=ball, text=commentary_text)

                    # Update inning totals
                    inning.total_runs += ball.runs + ball.extra_runs
                    inning.extras += ball.extra_runs
                    
                    # Update extras breakdown
                    if ball.is_extra:
                        if ball.extra_type == 'wide':
                            inning.wides += ball.extra_runs
                        elif ball.extra_type == 'noball':
                            inning.no_balls += ball.extra_runs
                        elif ball.extra_type == 'bye':
                            inning.byes += ball.extra_runs
                        elif ball.extra_type == 'legbye':
                            inning.leg_byes += ball.extra_runs

                    if ball.is_wicket:
                        inning.wickets += 1

                    # Update over totals
                    over.total_runs += ball.runs + ball.extra_runs
                    over.extras += ball.extra_runs
                    if ball.is_wicket:
                        over.wickets += 1

                    # Update batting record
                    batting_record, _ = BattingRecord.objects.get_or_create(
                        inning=inning, 
                        player=ball.batsman
                    )
                    batting_record.runs += ball.runs
                    
                    if not ball.is_extra:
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
                    bowling_record, _ = BowlingRecord.objects.get_or_create(
                        inning=inning, 
                        player=over.bowler
                    )
                    bowling_record.runs_conceded += ball.runs + ball.extra_runs
                    
                    if ball.is_extra:
                        if ball.extra_type == 'wide':
                            bowling_record.wides += 1
                        elif ball.extra_type == 'noball':
                            bowling_record.no_balls += 1
                    else:
                        bowling_record.dots += 1 if ball.runs == 0 else 0
                    
                    if ball.is_wicket and ball.wicket_type not in ['run_out', 'retired', 'timed_out', 'obstructing', 'hit_twice']:
                        bowling_record.wickets += 1

                    # Update partnership
                    if inning.striker and inning.non_striker:
                        partnership, _ = Partnership.objects.get_or_create(
                            inning=inning,
                            batsman1=inning.striker,
                            batsman2=inning.non_striker,
                            is_active=True,
                            defaults={'wicket_number': inning.wickets}
                        )
                        partnership.runs += ball.runs
                        if not ball.is_extra:
                            partnership.balls += 1
                        
                        # Close partnership if wicket falls
                        if ball.is_wicket:
                            partnership.is_active = False
                        
                        partnership.save()

                    # Handle ball counting and over completion
                    if not ball.is_extra or ball.extra_type == 'noball':
                        over.balls_bowled += 1
                        
                        if over.balls_bowled >= 6:
                            over.is_completed = True
                            
                            # Check if maiden over
                            if over.total_runs == 0:
                                over.is_maiden = True
                                bowling_record.maidens += 1
                            
                            # Update overs bowled for bowler
                            bowling_record.overs_bowled = int(bowling_record.overs_bowled) + 1
                            
                            inning.current_over = over_number
                            inning.current_ball = 0
                            
                            # Rotate strikers at end of over
                            inning.striker, inning.non_striker = inning.non_striker, inning.striker
                        else:
                            inning.current_over = over_number
                            inning.current_ball = over.balls_bowled

                    # Handle striker rotation for odd runs
                    if ball.runs % 2 == 1 and not ball.is_extra:
                        inning.striker, inning.non_striker = inning.non_striker, inning.striker

                    # Check if inning is completed
                    if (inning.wickets >= 10 or 
                        (inning.current_over >= match.overs_per_innings - 1 and over.is_completed)):
                        inning.is_completed = True
                        inning.total_overs = inning.current_over + (inning.current_ball / 10.0)

                        # Check for second inning
                        if inning.inning_number == 1:
                            match.status = 'inning2'
                            match.save()

                            # Create second inning
                            batting_team = inning.bowling_team
                            bowling_team = inning.batting_team

                            inning2, _ = Inning.objects.get_or_create(
                                match=match,
                                inning_number=2,
                                defaults={
                                    'batting_team': batting_team,
                                    'bowling_team': bowling_team,
                                }
                            )

                            # Initialize records for second inning
                            for idx, player in enumerate(batting_team.players.all()[:11], 1):
                                BattingRecord.objects.get_or_create(
                                    inning=inning2, 
                                    player=player,
                                    defaults={'batting_position': idx}
                                )
                            for player in bowling_team.players.all()[:11]:
                                BowlingRecord.objects.get_or_create(inning=inning2, player=player)
                        
                        # Check if match is completed (second inning done)
                        elif inning.inning_number == 2:
                            match.status = 'completed'
                            
                            # Auto-calculate result
                            inning1 = Inning.objects.get(match=match, inning_number=1)
                            inning2_runs = inning.total_runs
                            inning1_runs = inning1.total_runs
                            
                            if inning2_runs > inning1_runs:
                                match.winning_team = inning.batting_team
                                match.result = 'team2_win' if inning.batting_team == match.team2 else 'team1_win'
                                match.win_margin = f"by {10 - inning.wickets} wickets"
                            elif inning1_runs > inning2_runs:
                                match.winning_team = inning.bowling_team
                                match.result = 'team1_win' if inning.bowling_team == match.team1 else 'team2_win'
                                match.win_margin = f"by {inning1_runs - inning2_runs} runs"
                            else:
                                match.result = 'tie'
                                match.status = 'tie'
                            
                            match.save()

                    inning.save()
                    over.save()
                    bowling_record.save()

                    return Response({
                        'ball': BallSerializer(ball).data,
                        'current_over': inning.current_over,
                        'current_ball': inning.current_ball,
                        'over_completed': over.is_completed,
                        'over_number': over_number,
                        'balls_bowled_in_over': over.balls_bowled,
                        'inning_completed': inning.is_completed,
                        'match_status': match.status
                    })
                else:
                    return Response(ball_serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def complete_match(self, request, pk=None):
        """Manually complete a match and set result"""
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
        """Get detailed scorecard"""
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
            inning_data['partnerships'] = PartnershipSerializer(
                inning.partnerships.all(), many=True
            ).data
            data['innings'].append(inning_data)
        
        return Response(data)
    
    @action(detail=True, methods=['get'])
    def live_score(self, request, pk=None):
        """Get live score summary"""
        match = self.get_object()
        
        current_inning = match.innings.filter(is_completed=False).first()
        
        if not current_inning:
            current_inning = match.innings.last()
        
        data = {
            'match_id': match.id,
            'status': match.status,
            'team1': match.team1.name,
            'team2': match.team2.name,
            'venue': match.venue,
            'current_inning': {
                'inning_number': current_inning.inning_number if current_inning else None,
                'batting_team': current_inning.batting_team.name if current_inning else None,
                'score': f"{current_inning.total_runs}/{current_inning.wickets}" if current_inning else "0/0",
                'overs': f"{current_inning.current_over}.{current_inning.current_ball}" if current_inning else "0.0",
                'striker': current_inning.striker.display_name if current_inning and current_inning.striker else None,
                'non_striker': current_inning.non_striker.display_name if current_inning and current_inning.non_striker else None,
                'bowler': current_inning.current_bowler.display_name if current_inning and current_inning.current_bowler else None,
            },
            'result': match.win_margin if match.status == 'completed' else None
        }
        
        return Response(data)

    @action(detail=True, methods=['get'])
    def statistics(self, request, pk=None):
        """Get aggregated match statistics used by frontend dashboards"""
        match = self.get_object()

        innings = list(match.innings.all().order_by('inning_number'))
        stats = {
            'match_id': match.id,
            'status': match.status,
            'teams': {
                'team1': match.team1.name,
                'team2': match.team2.name,
            },
            'innings': []
        }

        for inning in innings:
            overs = Over.objects.filter(inning=inning).order_by('over_number')
            runs_per_over = [o.total_runs for o in overs]
            total_runs = inning.total_runs
            wickets = inning.wickets
            overs_completed = inning.current_over + (inning.current_ball / 10.0)
            run_rate = round((total_runs / overs_completed), 2) if overs_completed > 0 else 0

            top_batsmen = list(
                inning.batting_records.order_by('-runs', '-fours', '-sixes').values(
                    'player_id', 'player__display_name', 'runs', 'balls_faced', 'fours', 'sixes', 'is_out'
                )[:3]
            )
            top_bowlers = list(
                inning.bowling_records.order_by('-wickets', 'runs_conceded').values(
                    'player_id', 'player__display_name', 'wickets', 'runs_conceded', 'overs_bowled', 'maidens'
                )[:3]
            )

            stats['innings'].append({
                'inning_number': inning.inning_number,
                'batting_team': inning.batting_team.name,
                'bowling_team': inning.bowling_team.name,
                'score': {
                    'runs': total_runs,
                    'wickets': wickets,
                    'overs': float(f"{inning.current_over}.{inning.current_ball}")
                },
                'run_rate': run_rate,
                'runs_per_over': runs_per_over,
                'top_batsmen': top_batsmen,
                'top_bowlers': top_bowlers,
            })

        return Response(stats)
    
    @action(detail=True, methods=['get'])
    def manhattan(self, request, pk=None):
        """Get Manhattan chart data (runs per over)"""
        match = self.get_object()
        inning_number = int(request.query_params.get('inning_number', 1))
        
        try:
            inning = Inning.objects.get(match=match, inning_number=inning_number)
            overs = Over.objects.filter(inning=inning).order_by('over_number')
            
            data = [
                {
                    'over_number': over.over_number,
                    'runs': over.total_runs
                }
                for over in overs
            ]
            
            return Response(data)
        except Inning.DoesNotExist:
            return Response({'error': 'Inning not found'}, status=status.HTTP_404_NOT_FOUND)
    
    @action(detail=True, methods=['get'])
    def worm_chart(self, request, pk=None):
        """Get worm chart data (cumulative runs over time)"""
        match = self.get_object()
        
        innings_data = []
        
        for inning in match.innings.all():
            cumulative_runs = 0
            wickets = 0
            data_points = []
            
            overs = Over.objects.filter(inning=inning).order_by('over_number')
            
            for over in overs:
                cumulative_runs += over.total_runs
                wickets += over.wickets
                data_points.append({
                    'over': float(f"{over.over_number}.{over.balls_bowled}"),
                    'cumulative_runs': cumulative_runs,
                    'wickets': wickets
                })
            
            innings_data.append({
                'inning_number': inning.inning_number,
                'batting_team': inning.batting_team.name,
                'data': data_points
            })
        
        return Response(innings_data)

class InningViewSet(viewsets.ModelViewSet):
    queryset = Inning.objects.all()
    serializer_class = InningSerializer
    authentication_classes = []
    permission_classes = []
    
    def get_queryset(self):
        queryset = Inning.objects.all()
        match_id = self.request.query_params.get('match_id')
        if match_id:
            queryset = queryset.filter(match_id=match_id)
        return queryset

class BattingRecordViewSet(viewsets.ModelViewSet):
    queryset = BattingRecord.objects.all()
    serializer_class = BattingRecordSerializer
    authentication_classes = []
    permission_classes = []
    
    def get_queryset(self):
        queryset = BattingRecord.objects.all()
        inning_id = self.request.query_params.get('inning_id')
        if inning_id:
            queryset = queryset.filter(inning_id=inning_id)
        return queryset

class BowlingRecordViewSet(viewsets.ModelViewSet):
    queryset = BowlingRecord.objects.all()
    serializer_class = BowlingRecordSerializer
    authentication_classes = []
    permission_classes = []
    
    def get_queryset(self):
        queryset = BowlingRecord.objects.all()
        inning_id = self.request.query_params.get('inning_id')
        if inning_id:
            queryset = queryset.filter(inning_id=inning_id)
        return queryset

class PlayerStatsViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = PlayerStats.objects.all()
    serializer_class = PlayerStatsSerializer
    authentication_classes = []
    permission_classes = []