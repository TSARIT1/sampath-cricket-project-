from django.db import models
from django.core.validators import MinValueValidator, MaxValueValidator

ROLE_CHOICES = [
    ('batsman', 'Batsman'),
    ('bowler', 'Bowler'),
    ('allrounder', 'All-rounder'),
    ('wicketkeeper', 'Wicket Keeper'),
]

BOWLER_TYPE_CHOICES = [
    ('', 'Not a bowler'),
    ('fast', 'Fast Bowler'),
    ('medium', 'Medium Pace'),
    ('spin', 'Spin Bowler'),
    ('leg-spin', 'Leg Spin'),
    ('off-spin', 'Off Spin'),
]

BATSMAN_TYPE_CHOICES = [
    ('opener', 'Opener'),
    ('middle_order', 'Middle Order'),
    ('finisher', 'Finisher'),
    ('allrounder', 'All-rounder'),
    ('tail_ender', 'Tail-Ender'),
]

class Team(models.Model):
    name = models.CharField(max_length=100, unique=True)
    short_name = models.CharField(max_length=10, blank=True)
    logo_url = models.URLField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    
    def __str__(self):
        return self.name
    
    class Meta:
        ordering = ['name']

class Player(models.Model):
    team = models.ForeignKey(Team, related_name='players', on_delete=models.CASCADE)
    fname = models.CharField(max_length=50, verbose_name='First Name')
    lname = models.CharField(max_length=50, verbose_name='Last Name')
    display_name = models.CharField(max_length=100, blank=True)
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='batsman')
    batsman_type = models.CharField(max_length=20, choices=BATSMAN_TYPE_CHOICES, blank=True)
    bowler_type = models.CharField(max_length=20, choices=BOWLER_TYPE_CHOICES, blank=True)
    left_handed = models.BooleanField(default=False)
    age = models.PositiveIntegerField(default=18, validators=[MinValueValidator(15), MaxValueValidator(50)])
    jersey_number = models.PositiveIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(99)])
    created_at = models.DateTimeField(auto_now_add=True)
    
    def save(self, *args, **kwargs):
        if not self.display_name:
            self.display_name = f"{self.fname[0]}. {self.lname}"
        super().save(*args, **kwargs)
    
    def __str__(self):
        return self.display_name or f"{self.fname} {self.lname}"
    
    class Meta:
        unique_together = ['team', 'jersey_number']

class Match(models.Model):
    MATCH_TYPE_CHOICES = [
        ('T20', 'T20 (20 overs)'),
        ('ODI', 'ODI (50 overs)'),
        ('Test', 'Test Match'),
        ('T10', 'T10 (10 overs)'),
        ('super_over', 'Super Over'),

    ]
    
    MATCH_STATUS_CHOICES = [
        ('scheduled', 'Scheduled'),
        ('toss', 'Toss'),
        ('inning1', 'First Innings'),
        ('inning2', 'Second Innings'),
        ('completed', 'Completed'),
        ('tie', 'Tie'),
        ('draw', 'Draw'),
        ('super_over', 'Super Over'),
    ]
    
    RESULT_CHOICES = [
        ('team1_win', 'Team 1 Win'),
        ('team2_win', 'Team 2 Win'),
        ('tie', 'Tie'),
        ('draw', 'Draw'),
        ('no_result', 'No Result'),
    ]
    
    match_type = models.CharField(max_length=10, choices=MATCH_TYPE_CHOICES, default='T20')
    overs_per_innings = models.PositiveIntegerField(default=20)
    team1 = models.ForeignKey(Team, related_name='home_matches', on_delete=models.CASCADE)
    team2 = models.ForeignKey(Team, related_name='away_matches', on_delete=models.CASCADE)
    venue = models.CharField(max_length=200, default='Fischer County Ground')
    # match_date = models.DateField()
    
    # Toss information
    toss_winner = models.ForeignKey(Team, related_name='toss_wins', on_delete=models.SET_NULL, null=True, blank=True)
    toss_decision = models.CharField(max_length=10, choices=[('bat', 'Bat'), ('bowl', 'Bowl')], blank=True)
    
    # Match status and result
    status = models.CharField(max_length=20, choices=MATCH_STATUS_CHOICES, default='scheduled')
    result = models.CharField(max_length=20, choices=RESULT_CHOICES, blank=True)
    winning_team = models.ForeignKey(Team, related_name='match_wins', on_delete=models.SET_NULL, null=True, blank=True)
    win_margin = models.CharField(max_length=50, blank=True)
    
    # Match officials
    umpire1 = models.CharField(max_length=100, blank=True)
    umpire2 = models.CharField(max_length=100, blank=True)
    third_umpire = models.CharField(max_length=100, blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    def __str__(self):
        return f"{self.team1} vs {self.team2} - {self.venue}"

class Inning(models.Model):
    match = models.ForeignKey(Match, related_name='innings', on_delete=models.CASCADE)
    inning_number = models.PositiveIntegerField()
    batting_team = models.ForeignKey(Team, related_name='batting_innings', on_delete=models.CASCADE)
    bowling_team = models.ForeignKey(Team, related_name='bowling_innings', on_delete=models.CASCADE)
    
    # Scorecard
    total_runs = models.PositiveIntegerField(default=0)
    wickets = models.PositiveIntegerField(default=0)
    extras = models.PositiveIntegerField(default=0)
    total_overs = models.FloatField(default=0.0)
    
    # Extras breakdown
    wides = models.PositiveIntegerField(default=0)
    no_balls = models.PositiveIntegerField(default=0)
    byes = models.PositiveIntegerField(default=0)
    leg_byes = models.PositiveIntegerField(default=0)
    penalty_runs = models.PositiveIntegerField(default=0)
    
    # Current state
    current_over = models.PositiveIntegerField(default=0)
    current_ball = models.PositiveIntegerField(default=0)
    striker = models.ForeignKey(Player, related_name='striker_innings', on_delete=models.SET_NULL, null=True)
    non_striker = models.ForeignKey(Player, related_name='non_striker_innings', on_delete=models.SET_NULL, null=True)
    current_bowler = models.ForeignKey(Player, related_name='bowling_innings', on_delete=models.SET_NULL, null=True)
    
    is_completed = models.BooleanField(default=False)
    
    class Meta:
        unique_together = ['match', 'inning_number']
    
    def __str__(self):
        return f"Inning {self.inning_number} - {self.batting_team} ({self.total_runs}/{self.wickets})"

class Over(models.Model):
    inning = models.ForeignKey(Inning, related_name='overs', on_delete=models.CASCADE)
    over_number = models.PositiveIntegerField()
    bowler = models.ForeignKey(Player, related_name='bowled_overs', on_delete=models.CASCADE)
    total_runs = models.PositiveIntegerField(default=0)
    wickets = models.PositiveIntegerField(default=0)
    extras = models.PositiveIntegerField(default=0)
    balls_bowled = models.IntegerField(default=0)
    is_maiden = models.BooleanField(default=False)
    is_completed = models.BooleanField(default=False)
    
    class Meta:
        unique_together = ['inning', 'over_number']
        ordering = ['over_number']
    
    def __str__(self):
        return f"Over {self.over_number} by {self.bowler}"

class Ball(models.Model):
    EVENT_CHOICES = [
        ('dot', 'Dot Ball'),
        ('single', 'Single'),
        ('two', 'Two Runs'),
        ('three', 'Three Runs'),
        ('four', 'Four'),
        ('five', 'Five'),
        ('six', 'Six'),
        ('wide', 'Wide'),
        ('noball', 'No Ball'),
        ('bye', 'Bye'),
        ('legbye', 'Leg Bye'),
        ('penalty', 'Penalty Runs'),
        ('wicket', 'Wicket'),
    ]
    
    WICKET_TYPE_CHOICES = [
        ('bowled', 'Bowled'),
        ('caught', 'Caught'),
        ('lbw', 'LBW'),
        ('run_out', 'Run Out'),
        ('stumped', 'Stumped'),
        ('hit_wicket', 'Hit Wicket'),
        ('retired', 'Retired Hurt'),
        ('timed_out', 'Timed Out'),
        ('obstructing', 'Obstructing the Field'),
        ('hit_twice', 'Hit the Ball Twice'),
    ]
    
    over = models.ForeignKey(Over, related_name='balls', on_delete=models.CASCADE)
    ball_number = models.PositiveIntegerField()
    batsman = models.ForeignKey(Player, related_name='faced_balls', on_delete=models.CASCADE)
    
    # Basic ball info
    runs = models.PositiveIntegerField(default=0)
    is_extra = models.BooleanField(default=False)
    extra_type = models.CharField(max_length=20, blank=True)
    extra_runs = models.PositiveIntegerField(default=0)
    event = models.CharField(max_length=20, choices=EVENT_CHOICES)
    
    # Wicket information
    is_wicket = models.BooleanField(default=False)
    wicket_type = models.CharField(max_length=20, choices=WICKET_TYPE_CHOICES, blank=True)
    fielder = models.ForeignKey(Player, related_name='fielding_wickets', on_delete=models.SET_NULL, null=True, blank=True)
    dismissed_batsman = models.ForeignKey(Player, related_name='dismissals', on_delete=models.SET_NULL, null=True, blank=True)
    
    # Ball tracking
    ball_trajectory_x = models.FloatField(null=True, blank=True)
    ball_trajectory_y = models.FloatField(null=True, blank=True)
    shot_type = models.CharField(max_length=50, blank=True)  # Drive, Pull, Hook, etc.
    
    timestamp = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ['ball_number']
    
    def __str__(self):
        return f"Ball {self.over.over_number}.{self.ball_number} - {self.event}"

class BattingRecord(models.Model):
    inning = models.ForeignKey(Inning, related_name='batting_records', on_delete=models.CASCADE)
    player = models.ForeignKey(Player, on_delete=models.CASCADE)
    batting_position = models.PositiveIntegerField(default=1)
    runs = models.PositiveIntegerField(default=0)
    balls_faced = models.PositiveIntegerField(default=0)
    fours = models.PositiveIntegerField(default=0)
    sixes = models.PositiveIntegerField(default=0)
    strike_rate = models.FloatField(default=0.0)
    is_out = models.BooleanField(default=False)
    dismissal_type = models.CharField(max_length=20, blank=True)
    fielder = models.ForeignKey(Player, related_name='catches', on_delete=models.SET_NULL, null=True, blank=True)
    bowler = models.ForeignKey(Player, related_name='wickets_taken', on_delete=models.SET_NULL, null=True, blank=True)
    
    class Meta:
        unique_together = ['inning', 'player']
        ordering = ['batting_position']
    
    def save(self, *args, **kwargs):
        if self.balls_faced > 0:
            self.strike_rate = round((self.runs / self.balls_faced) * 100, 2)
        super().save(*args, **kwargs)

class BowlingRecord(models.Model):
    inning = models.ForeignKey(Inning, related_name='bowling_records', on_delete=models.CASCADE)
    player = models.ForeignKey(Player, on_delete=models.CASCADE)
    overs_bowled = models.FloatField(default=0.0)
    maidens = models.PositiveIntegerField(default=0)
    runs_conceded = models.PositiveIntegerField(default=0)
    wickets = models.PositiveIntegerField(default=0)
    wides = models.PositiveIntegerField(default=0)
    no_balls = models.PositiveIntegerField(default=0)
    economy_rate = models.FloatField(default=0.0)
    dots = models.PositiveIntegerField(default=0)
    
    class Meta:
        unique_together = ['inning', 'player']
    
    def save(self, *args, **kwargs):
        if self.overs_bowled > 0:
            self.economy_rate = round(self.runs_conceded / self.overs_bowled, 2)
        super().save(*args, **kwargs)

class Partnership(models.Model):
    inning = models.ForeignKey(Inning, related_name='partnerships', on_delete=models.CASCADE)
    batsman1 = models.ForeignKey(Player, related_name='partnerships1', on_delete=models.CASCADE)
    batsman2 = models.ForeignKey(Player, related_name='partnerships2', on_delete=models.CASCADE)
    runs = models.PositiveIntegerField(default=0)
    balls = models.PositiveIntegerField(default=0)
    wicket_number = models.PositiveIntegerField(default=1)
    is_active = models.BooleanField(default=True)
    
    def __str__(self):
        return f"{self.batsman1} & {self.batsman2} - {self.runs} runs"

# New models for enhanced features
class PlayerStats(models.Model):
    player = models.OneToOneField(Player, on_delete=models.CASCADE, related_name='career_stats')
    matches_played = models.PositiveIntegerField(default=0)
    total_runs = models.PositiveIntegerField(default=0)
    total_wickets = models.PositiveIntegerField(default=0)
    highest_score = models.PositiveIntegerField(default=0)
    best_bowling_figures = models.CharField(max_length=20, blank=True)
    batting_average = models.FloatField(default=0.0)
    bowling_average = models.FloatField(default=0.0)
    
    def __str__(self):
        return f"{self.player} Stats"

class Commentary(models.Model):
    ball = models.OneToOneField(Ball, on_delete=models.CASCADE, related_name='commentary')
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    
    def __str__(self):
        return f"Commentary for {self.ball}"