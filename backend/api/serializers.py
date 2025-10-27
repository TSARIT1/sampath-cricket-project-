from rest_framework import serializers
from .models import *

class PlayerSerializer(serializers.ModelSerializer):
    team_name = serializers.CharField(source='team.name', read_only=True)
    
    class Meta:
        model = Player
        fields = '__all__'

class TeamSerializer(serializers.ModelSerializer):
    players = PlayerSerializer(many=True, read_only=True)
    player_count = serializers.SerializerMethodField()
    
    class Meta:
        model = Team
        fields = '__all__'
    
    def get_player_count(self, obj):
        return obj.players.count()

class BattingRecordSerializer(serializers.ModelSerializer):
    player_name = serializers.CharField(source='player.display_name', read_only=True)
    
    class Meta:
        model = BattingRecord
        fields = '__all__'

class BowlingRecordSerializer(serializers.ModelSerializer):
    player_name = serializers.CharField(source='player.display_name', read_only=True)
    
    class Meta:
        model = BowlingRecord
        fields = '__all__'

class BallSerializer(serializers.ModelSerializer):
    batsman_name = serializers.CharField(source='batsman.display_name', read_only=True)
    bowler_name = serializers.CharField(source='over.bowler.display_name', read_only=True)
    
    class Meta:
        model = Ball
        fields = '__all__'

class OverSerializer(serializers.ModelSerializer):
    balls = BallSerializer(many=True, read_only=True)
    bowler_name = serializers.CharField(source='bowler.display_name', read_only=True)
    
    class Meta:
        model = Over
        fields = '__all__'

class InningSerializer(serializers.ModelSerializer):
    batting_team_name = serializers.CharField(source='batting_team.name', read_only=True)
    bowling_team_name = serializers.CharField(source='bowling_team.name', read_only=True)
    striker_name = serializers.CharField(source='striker.display_name', read_only=True)
    non_striker_name = serializers.CharField(source='non_striker.display_name', read_only=True)
    bowler_name = serializers.CharField(source='current_bowler.display_name', read_only=True)
    overs = OverSerializer(many=True, read_only=True)
    batting_records = BattingRecordSerializer(many=True, read_only=True)
    bowling_records = BowlingRecordSerializer(many=True, read_only=True)
    
    class Meta:
        model = Inning
        fields = '__all__'

class MatchSerializer(serializers.ModelSerializer):
    team1_name = serializers.CharField(source='team1.name', read_only=True)
    team2_name = serializers.CharField(source='team2.name', read_only=True)
    toss_winner_name = serializers.CharField(source='toss_winner.name', read_only=True)
    winning_team_name = serializers.CharField(source='winning_team.name', read_only=True)
    innings = InningSerializer(many=True, read_only=True)
    
    class Meta:
        model = Match
        fields = '__all__'

 

class TossSerializer(serializers.Serializer):
    toss_winner = serializers.PrimaryKeyRelatedField(queryset=Team.objects.all())
    toss_decision = serializers.ChoiceField(choices=[('bat', 'Bat'), ('bowl', 'Bowl')])

class BallDataSerializer(serializers.ModelSerializer):
    class Meta:
        model = Ball
        exclude = ['over', 'timestamp']
    
    def validate(self, data):
        if data.get('is_wicket') and not data.get('wicket_type'):
            raise serializers.ValidationError("Wicket type is required when wicket is taken")
        return data

class MatchResultSerializer(serializers.Serializer):
    result = serializers.ChoiceField(choices=Match.RESULT_CHOICES)
    winning_team = serializers.PrimaryKeyRelatedField(
        queryset=Team.objects.all(), 
        required=False, 
        allow_null=True
    )
    win_margin = serializers.CharField(required=False, allow_blank=True)

class MatchListSerializer(serializers.ModelSerializer):
    team1_name = serializers.CharField(source='team1.name', read_only=True)
    team2_name = serializers.CharField(source='team2.name', read_only=True)
    venue = serializers.CharField(default='Fischer County Ground')
    
    class Meta:
        model = Match
        fields = ['id', 'team1', 'team2', 'team1_name', 'team2_name', 'venue', 'status', 'match_type']

class PlayerStatsSerializer(serializers.ModelSerializer):
    player_name = serializers.CharField(source='player.display_name', read_only=True)
    
    class Meta:
        model = PlayerStats
        fields = ['id', 'player', 'player_name', 'matches_played', 'total_runs', 'total_wickets', 
                 'highest_score', 'best_bowling_figures', 'batting_average', 'bowling_average']

class PartnershipSerializer(serializers.ModelSerializer):
    batsman1_name = serializers.CharField(source='batsman1.display_name', read_only=True)
    batsman2_name = serializers.CharField(source='batsman2.display_name', read_only=True)
    
    class Meta:
        model = Partnership
        fields = '__all__'



class MatchCreateSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Match
        fields = ['id', 'match_type', 'overs_per_innings', 'team1', 'team2', 'venue', 'status']
