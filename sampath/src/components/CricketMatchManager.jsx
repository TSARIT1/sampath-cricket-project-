// src/components/CricketMatchManager.jsx
import React, { useEffect, useState, useRef } from 'react';
import axios from 'axios';
import SetupScreen from './SetupScreen';
import PlayingScreen from './PlayingScreen';
import MatchCompleteScreen from './MatchCompleteScreen';
import PlayerManagementContent from './PlayerManagementContent';
import TossDecisionContent from './TossDecisionContent';
import MatchResultContent from './MatchResultContent';
import Toast from './Toast';
import Modal from './Modal';

// API Base URL - adjust according to your Django server
const API_BASE_URL = 'http://127.0.0.1:8000/api';

const CricketMatchManager = () => {
  const MATCH_STATE_KEY = 'cricket_match_state';

  // State
  const [gameState, setGameState] = useState('setup');
  const [toast, setToast] = useState({ message: '', type: '', visible: false });
  const [modals, setModals] = useState({
    playerManagement: false,
    tossDecision: false,
    matchResult: false,
    resumePrompt: false
  });
  const [availableTeams, setAvailableTeams] = useState([]);
  const [allPlayers, setAllPlayers] = useState([]);
  const [matchData, setMatchData] = useState(null);
  const [liveScore, setLiveScore] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  
  const [matchConfig, setMatchConfig] = useState({
    id: null,
    matchType: 'T20',
    customMatchType: '',
    overs: 20,
    team1: '',
    team2: '',
    venue: 'Fischer County Ground',
    tossWinner: '',
    tossDecision: '',
    currentInnings: 1
  });
  
  const [teams, setTeams] = useState({
    team1: {
      id: null,
      name: '',
      short_name: '',
      players: []
    },
    team2: {
      id: null,
      name: '',
      short_name: '',
      players: []
    }
  });
  
  const matchIdRef = useRef(null);

  // Direct API calls with axios
  const apiGet = async (endpoint) => {
    try {
      const response = await axios.get(`${API_BASE_URL}${endpoint}`);
      return response;
    } catch (error) {
      console.error(`❌ GET ${endpoint} Error:`, error);
      throw error;
    }
  };

  const apiPost = async (endpoint, data) => {
    try {
      const response = await axios.post(`${API_BASE_URL}${endpoint}`, data);
      return response;
    } catch (error) {
      console.error(`❌ POST ${endpoint} Error:`, error);
      throw error;
    }
  };

  // API Functions
  const getTeams = async () => {
    return await apiGet('/teams/');
  };

  const createTeam = async (teamData) => {
    return await apiPost('/teams/', teamData);
  };

  const getPlayers = async () => {
    return await apiGet('/players/');
  };

  const createPlayer = async (playerData) => {
    return await apiPost('/players/', playerData);
  };

  const getMatches = async () => {
    return await apiGet('/matches/');
  };

  const createMatch = async (matchData) => {
    return await apiPost('/matches/', matchData);
  };

  const setToss = async (matchId, tossData) => {
    return await apiPost(`/matches/${matchId}/set_toss/`, tossData);
  };

  const updatePlayers = async (matchId, playersData) => {
    return await apiPost(`/matches/${matchId}/update_players/`, playersData);
  };

  const addBall = async (matchId, ballData) => {
    return await apiPost(`/matches/${matchId}/add_ball/`, ballData);
  };

  const getScorecard = async (matchId) => {
    return await apiGet(`/matches/${matchId}/scorecard/`);
  };

  const getLiveScore = async (matchId) => {
    return await apiGet(`/matches/${matchId}/live_score/`);
  };

  const getMatchStatistics = async (matchId) => {
    return await apiGet(`/matches/${matchId}/statistics/`);
  };

  const completeMatch = async (matchId, resultData) => {
    return await apiPost(`/matches/${matchId}/complete_match/`, resultData);
  };

  const getPlayerStats = async (playerId) => {
    return await apiGet(`/players/${playerId}/career_stats/`);
  };

  const getTeamStatistics = async (teamId) => {
    return await apiGet(`/teams/${teamId}/statistics/`);
  };

  // API Data Fetching Functions
  const fetchAllData = async () => {
    
    try {
      // Fetch teams
      const teamsResponse = await getTeams();
  
      
      // Handle different response formats
      let teamsData = [];
      if (Array.isArray(teamsResponse.data)) {
        teamsData = teamsResponse.data;
      } else if (teamsResponse.data && teamsResponse.data.results) {
        teamsData = teamsResponse.data.results;
      } else if (teamsResponse.data) {
        teamsData = [teamsResponse.data];
      }
      
      setAvailableTeams(teamsData);

      // Fetch players
      const playersResponse = await getPlayers();
      
      
      let playersData = [];
      if (Array.isArray(playersResponse.data)) {
        playersData = playersResponse.data;
      } else if (playersResponse.data && playersResponse.data.results) {
        playersData = playersResponse.data.results;
      } else if (playersResponse.data) {
        playersData = [playersResponse.data];
      }
      
      setAllPlayers(playersData);

      // Restore from persisted state if available; otherwise try API
      const persistedMatchId = localStorage.getItem('matchId');
      if (persistedMatchId) {
        matchIdRef.current = parseInt(persistedMatchId);
        await fetchMatchDetails(matchIdRef.current);
      } else {
        const matchesResponse = await getMatches();
        const possibleId = matchesResponse?.data?.id;
        if (possibleId) {
          matchIdRef.current = possibleId;
          await fetchMatchDetails(possibleId);
        }
      }

    } catch (error) {
      console.error('❌ Error fetching data:', error);
      showToast('Error fetching data from server', 'error');
    }
  };

  const fetchMatchDetails = async (matchId) => {
    
    try {
      // Fetch live score
      const liveResponse = await getLiveScore(matchId);
      setLiveScore(liveResponse.data);

      // Fetch scorecard
      const scorecardResponse = await getScorecard(matchId);
      setScorecard(scorecardResponse.data);

      // Fetch match details
      const matchResponse = await getMatches();
      let matchesData = [];
      if (Array.isArray(matchResponse.data)) {
        matchesData = matchResponse.data;
      } else if (matchResponse.data && matchResponse.data.results) {
        matchesData = matchResponse.data.results;
      }
      
      const currentMatch = matchesData.find(m => m.id === matchId);
      setMatchData(currentMatch);

    } catch (error) {
      console.error('❌ Error fetching match details:', error);
      // Stop here silently to avoid cascading state updates/crash on save flow
      return;
    }
  };

  const fetchTeamStatistics = async (teamId) => {
    try {
      const response = await getTeamStatistics(teamId);
      return response.data;
    } catch (error) {
      console.error(`❌ Error fetching team ${teamId} stats:`, error);
      throw error;
    }
  };

  const fetchPlayerCareerStats = async (playerId) => {
    try {
      const response = await getPlayerStats(playerId);
      return response.data;
    } catch (error) {
      console.error(`❌ Error fetching player ${playerId} stats:`, error);
      throw error;
    }
  };

  // Enhanced team creation with immediate data refresh
  const handleCreateTeam = async (teamData) => {
    try {
      const response = await createTeam(teamData);
      
      showToast(`Team "${teamData.name}" created successfully!`, 'success');
      await fetchAllData(); // Refresh all data
      return response.data;
    } catch (error) {
      console.error('❌ Error creating team:', error);
      const errorMsg = error.response?.data ? JSON.stringify(error.response.data) : 'Please try again.';
      showToast(`Error creating team: ${errorMsg}`, 'error');
      throw error;
    }
  };

  // Enhanced player creation
  const handleCreatePlayer = async (playerData) => {
    try {
      const response = await createPlayer(playerData);
      
      showToast(`Player "${playerData.fname} ${playerData.lname}" created!`, 'success');
      await fetchAllData(); // Refresh all data
      return response.data;
    } catch (error) {
      console.error('❌ Error creating player:', error);
      const errorMsg = error.response?.data ? JSON.stringify(error.response.data) : 'Please try again.';
      showToast(`Error creating player: ${errorMsg}`, 'error');
      throw error;
    }
  };

  // Enhanced match creation
 const startMatch = async () => {
  // Validation
  if (!matchConfig.team1 || !matchConfig.team2) {
    showToast('Please select both teams', 'error');
    return;
  }
  if (matchConfig.team1 === matchConfig.team2) {
    showToast('Please select different teams', 'error');
    return;
  }

  try {
    const matchPayload = {
      match_type:
        matchConfig.matchType === 'custom'
          ? matchConfig.customMatchType
          : matchConfig.matchType,
      overs_per_innings: matchConfig.overs,
      team1: parseInt(matchConfig.team1),
      team2: parseInt(matchConfig.team2),
      venue: matchConfig.venue,
      status: 'scheduled',
    };

  
    const createResponse = await createMatch(matchPayload);

    // ✅ FIX: Extract match ID correctly (directly from data)
    const matchId = createResponse.data?.id;

    if (!matchId) {
      console.error('❌ Match ID missing in API response:', createResponse.data);
      showToast('Error: Match ID not found in response', 'error');
      return;
    }

    // ✅ Save match ID in ref + state
    matchIdRef.current = matchId;

    // ✅ Persist to localStorage
    localStorage.setItem('matchId', String(matchId));
    localStorage.setItem(
      'matchConfig',
      JSON.stringify({ ...matchConfig, id: matchId, status: 'scheduled' })
    );

    setMatchConfig((prev) => ({
      ...prev,
      id: matchId,
      status: 'scheduled',
    }));


    // Fetch initial match details
    await fetchMatchDetails(matchId);

    // Proceed to toss
    setGameState('toss');
    openModal('tossDecision');
    showToast('Match created successfully!', 'success');
  } catch (error) {
    console.error('❌ Error in startMatch:', error);
    const errorMsg = error.response?.data
      ? JSON.stringify(error.response.data)
      : error.message;
    showToast(`Error creating match: ${errorMsg}`, 'error');
  }
};

  // Enhanced toss handling
  const handleTossDecision = async (winner, decision) => {
    const matchId = matchIdRef.current;
    
  

    if (!matchId) {
      showToast('Match ID not found. Please create the match again.', 'error');
      return;
    }

    try {
      const winnerTeam = winner === 'team1' ? teams.team1 : teams.team2;
      const tossData = {
        toss_winner: winnerTeam.id,
        toss_decision: decision
      };
      
      const response = await setToss(matchId, tossData);

      // Update local state
      setMatchConfig(prev => ({ 
        ...prev, 
        tossWinner: winner,
        tossDecision: decision,
        status: 'inning1'
      }));

      // Refresh match details
      await fetchMatchDetails(matchId);
      
      closeModal('tossDecision');
      setGameState('playing');
      // Persist status change for resume
      try {
        const persisted = JSON.parse(localStorage.getItem('matchConfig') || '{}');
        localStorage.setItem('matchConfig', JSON.stringify({
          ...persisted,
          status: 'inning1',
          tossWinner: winner,
          tossDecision: decision
        }));
      } catch {}
      showToast(`${winnerTeam.name} won the toss and chose to ${decision}`, 'success');
      
    } catch (error) {
      console.error('❌ Error setting toss:', error);
      let errorMessage = 'Error setting toss decision';
      if (error.response?.data?.detail) errorMessage = error.response.data.detail;
      else if (error.response?.data) errorMessage = JSON.stringify(error.response.data);
      showToast(errorMessage, 'error');
    }
  };

  // Ball-by-ball updates
  const handleAddBall = async (ballData) => {
    const matchId = matchIdRef.current;
    if (!matchId) {
      showToast('Match ID not found', 'error');
      return;
    }

    try {
      // Normalize payload to ensure required shape
      const inferredInningNumberRaw = (ballData && ballData.inning_number) || matchData?.current_inning_number || matchConfig.currentInnings || 1;
      let inferredInningNumber = parseInt(inferredInningNumberRaw || 1, 10);
      if (!Number.isFinite(inferredInningNumber) || inferredInningNumber < 1) inferredInningNumber = 1;

      const inferredOverNumberRaw = (ballData && ballData.over_number) ?? liveScore?.current_over ?? scorecard?.current_over ?? 1;
      let inferredOverNumber = parseInt(inferredOverNumberRaw || 1, 10);
      if (!Number.isFinite(inferredOverNumber) || inferredOverNumber < 1) inferredOverNumber = 1;

      // If consumer passed a flat ball object (no `ball` wrapper), wrap it
      let normalizedBall = ballData?.ball ? { ...ballData.ball } : { ...(ballData || {}) };

      // Default ball_number if missing
      if (normalizedBall.ball_number == null) {
        const bnRaw = liveScore?.current_ball ?? 1;
        const bn = parseInt(bnRaw || 1, 10);
        normalizedBall.ball_number = Number.isFinite(bn) && bn > 0 ? bn : 1;
      }

      // Minimal defaults to satisfy backend shape
      if (normalizedBall.runs == null) normalizedBall.runs = 0;
      if (normalizedBall.event == null) normalizedBall.event = 'dot';
      // Coerce numeric fields
      normalizedBall.runs = parseInt(normalizedBall.runs || 0, 10);

      // Remove fields that belong to the envelope from the ball object
      delete normalizedBall.inning_number;
      delete normalizedBall.over_number;

      // Prune undefined values
      Object.keys(normalizedBall).forEach((k) => {
        if (normalizedBall[k] === undefined) delete normalizedBall[k];
      });

      const payload = {
        inning_number: inferredInningNumber,
        over_number: inferredOverNumber,
        ball: normalizedBall,
      };

      
      const response = await addBall(matchId, payload);
     

      // Refresh live data
      await fetchMatchDetails(matchId);
      
      return response.data;
    } catch (error) {
      console.error('❌ Error adding ball:', error);
      const errorMsg = error.response?.data ? JSON.stringify(error.response.data) : 'Please try again.';
      showToast(`Error adding ball: ${errorMsg}`, 'error');
      throw error;
    }
  };

  // Update players on field
  const handleUpdatePlayers = async (playersData) => {
    const matchId = matchIdRef.current;
    if (!matchId) {
      showToast('Match ID not found', 'error');
      return;
    }

    try {
      
      const response = await updatePlayers(matchId, playersData);
      
      
      await fetchMatchDetails(matchId);
      return response.data;
    } catch (error) {
      console.error('❌ Error updating players:', error);
      const errorMsg = error.response?.data ? JSON.stringify(error.response.data) : 'Please try again.';
      showToast(`Error updating players: ${errorMsg}`, 'error');
      throw error;
    }
  };

  // Complete match
  const finishMatch = async (resultData = null) => {
    const matchId = matchIdRef.current;
    
    if (!matchId) {
      showToast('Match ID not found', 'error');
      return;
    }

    try {
      const completeData = resultData || {
        result: 'team1_win',
        winning_team: teams.team1.id,
        win_margin: 'by 5 wickets'
      };
      
      const response = await completeMatch(matchId, completeData);

      setGameState('finished');
      localStorage.removeItem(MATCH_STATE_KEY);
      localStorage.removeItem('matchId');
      localStorage.removeItem('matchConfig');
      openModal('matchResult');
      showToast('Match completed successfully!', 'success');
      
    } catch (error) {
      console.error('❌ Error completing match:', error);
      const errorMsg = error.response?.data ? JSON.stringify(error.response.data) : 'Please try again.';
      showToast(`Error completing match: ${errorMsg}`, 'error');
    }
  };

  const resetMatch = () => {
    matchIdRef.current = null;
    localStorage.removeItem(MATCH_STATE_KEY);
    localStorage.removeItem('matchId');
    localStorage.removeItem('matchConfig');
    setGameState('setup');
    setMatchConfig({
      id: null,
      matchType: 'T20',
      customMatchType: '',
      overs: 20,
      team1: '',
      team2: '',
      venue: 'Fischer County Ground',
      tossWinner: '',
      tossDecision: '',
      currentInnings: 1
    });
    setMatchData(null);
    setLiveScore(null);
    setScorecard(null);
    showToast('New match started!', 'info');
  };

  const showToast = (message, type = 'info') => {
    setToast({ message, type, visible: true });
  };

  const hideToast = () => {
    setToast(prev => ({ ...prev, visible: false }));
  };

  const openModal = (modalName) => {
    setModals(prev => ({ ...prev, [modalName]: true }));
  };

  const closeModal = (modalName) => {
    setModals(prev => ({ ...prev, [modalName]: false }));
  };

  // Update teams when selection changes
  useEffect(() => {
    if (matchConfig.team1) {
      const selectedTeam = availableTeams.find(team => team.id === parseInt(matchConfig.team1));
      if (selectedTeam) {
        setTeams(prev => ({
          ...prev,
          team1: {
            id: selectedTeam.id,
            name: selectedTeam.name,
            short_name: selectedTeam.short_name,
            players: selectedTeam.players || []
          }
        }));
      }
    }
  }, [matchConfig.team1, availableTeams]);

  useEffect(() => {
    if (matchConfig.team2) {
      const selectedTeam = availableTeams.find(team => team.id === parseInt(matchConfig.team2));
      if (selectedTeam) {
        setTeams(prev => ({
          ...prev,
          team2: {
            id: selectedTeam.id,
            name: selectedTeam.name,
            short_name: selectedTeam.short_name,
            players: selectedTeam.players || []
          }
        }));
      }
    }
  }, [matchConfig.team2, availableTeams]);

  // Initial data fetch
  useEffect(() => {
    fetchAllData();
    // Prompt to resume if there is persisted state
    try {
      const persistedId = localStorage.getItem('matchId');
      const persistedConfig = localStorage.getItem('matchConfig');
      if (persistedId && persistedConfig) {
        const parsed = JSON.parse(persistedConfig);
        if (parsed?.status && parsed.status !== 'completed') {
          openModal('resumePrompt');
        }
      }
    } catch {}
  }, []);

  const handleResumeMatch = async () => {
    try {
      const persistedId = localStorage.getItem('matchId');
      const persistedConfigRaw = localStorage.getItem('matchConfig');
      if (!persistedId || !persistedConfigRaw) {
        closeModal('resumePrompt');
        return;
      }
      const persistedConfig = JSON.parse(persistedConfigRaw);
      matchIdRef.current = parseInt(persistedId);
      setMatchConfig(prev => ({ ...prev, ...persistedConfig, id: parseInt(persistedId) }));
      // Decide UI state based on status
      const status = persistedConfig.status;
      if (status === 'scheduled' || status === 'toss') {
        setGameState('toss');
        openModal('tossDecision');
      } else if (status === 'inning1' || status === 'inning2') {
        setGameState('playing');
      } else if (status === 'completed') {
        setGameState('finished');
      }
      await fetchMatchDetails(parseInt(persistedId));
    } catch (e) {
      console.error('❌ Error resuming match:', e);
    }
    closeModal('resumePrompt');
  };

  const handleEndPersistedMatch = () => {
    localStorage.removeItem(MATCH_STATE_KEY);
    localStorage.removeItem('matchId');
    localStorage.removeItem('matchConfig');
    closeModal('resumePrompt');
    resetMatch();
  };

  return (
    <>
      {gameState === 'setup' && (
        <SetupScreen
          matchConfig={matchConfig}
          setMatchConfig={setMatchConfig}
          teams={teams}
          setTeams={setTeams}
          availableTeams={availableTeams}
          allPlayers={allPlayers}
          onCreateTeam={handleCreateTeam}
          onCreatePlayer={handleCreatePlayer}
          onStartMatch={startMatch}
          onOpenPlayerManagement={() => openModal('playerManagement')}
          onFetchTeamStats={fetchTeamStatistics}
        />
      )}

      {gameState === 'playing' && (
        <PlayingScreen
          matchConfig={matchConfig}
          teams={teams}
          matchData={matchData}
          liveScore={liveScore}
          scorecard={scorecard}
          onAddBall={handleAddBall}
          onUpdatePlayers={handleUpdatePlayers}
          onFinishMatch={finishMatch}
          onOpenPlayerManagement={() => openModal('playerManagement')}
          onFetchMatchDetails={() => fetchMatchDetails(matchIdRef.current)}
          onFetchPlayerStats={fetchPlayerCareerStats}
        />
      )}

      {gameState === 'finished' && (
        <MatchCompleteScreen 
          onResetMatch={resetMatch} 
          matchData={matchData}
          scorecard={scorecard}
        />
      )}

      {/* Modals */}
      <Modal
        isOpen={modals.playerManagement}
        onClose={() => closeModal('playerManagement')}
        title="Player Management"
        size="xl"
      >
        <PlayerManagementContent
          teams={teams}
          setTeams={setTeams}
          allPlayers={allPlayers}
          showToast={showToast}
          onCreatePlayer={handleCreatePlayer}
          onFetchPlayerStats={fetchPlayerCareerStats}
        />
      </Modal>

      <Modal
        isOpen={modals.tossDecision}
        onClose={() => closeModal('tossDecision')}
        title="Toss Decision"
        size="md"
      >
        <TossDecisionContent
          matchConfig={matchConfig}
          teams={teams}
          onTossDecision={handleTossDecision}
        />
      </Modal>

      <Modal
        isOpen={modals.matchResult}
        onClose={() => closeModal('matchResult')}
        title="Match Result"
        size="lg"
      >
        <MatchResultContent
          matchConfig={matchConfig}
          teams={teams}
          matchData={matchData}
          scorecard={scorecard}
          onNewMatch={resetMatch}
        />
      </Modal>

      {/* Resume or End Prompt */}
      <Modal
        isOpen={modals.resumePrompt}
        onClose={() => closeModal('resumePrompt')}
        title="Resume match?"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-700">An ongoing match was found. Would you like to resume where you left off or end it and start a new match?</p>
          <div className="flex space-x-3">
            <button
              onClick={handleResumeMatch}
              className="flex-1 py-2 px-4 bg-green-600 text-white rounded-lg hover:bg-green-700"
            >
              Resume
            </button>
            <button
              onClick={handleEndPersistedMatch}
              className="flex-1 py-2 px-4 bg-red-600 text-white rounded-lg hover:bg-red-700"
            >
              End
            </button>
          </div>
        </div>
      </Modal>

      <Toast {...toast} onClose={hideToast} />
    </>
  );
};

export default CricketMatchManager;