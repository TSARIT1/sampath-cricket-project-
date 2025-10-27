
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    TeamViewSet, 
    PlayerViewSet, 
    MatchViewSet, 
    InningViewSet,
    BattingRecordViewSet,
    BowlingRecordViewSet,
    PlayerStatsViewSet
)

router = DefaultRouter()
router.register(r'teams', TeamViewSet, basename='team')
router.register(r'players', PlayerViewSet, basename='player')
router.register(r'matches', MatchViewSet, basename='match')
router.register(r'innings', InningViewSet, basename='inning')
router.register(r'batting-records', BattingRecordViewSet, basename='battingrecord')
router.register(r'bowling-records', BowlingRecordViewSet, basename='bowlingrecord')
router.register(r'player-stats', PlayerStatsViewSet, basename='playerstats')

urlpatterns = [
    path('', include(router.urls)),
]