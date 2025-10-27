// src/components/PlayingScreen.jsx
import React, { useState, useEffect } from 'react';
import { Trophy, Users } from 'lucide-react';
import axios from 'axios';
import BallInputPanel from './BallInputPanel';
import ScoreHeader from './ScoreHeader';
import CricketFieldingTracker from './CricketFieldingTracker';

// API Base URL - adjust according to your Django server
const API_BASE_URL = 'http://127.0.0.1:8000/api';

const PlayingScreen = ({
  matchConfig,
  teams,
  matchData,
  liveScore,
  scorecard,
  onAddBall,
  onUpdatePlayers,
  onFinishMatch,
  onOpenPlayerManagement,
  onFetchMatchDetails,
  onFetchPlayerStats
}) => {
  // State declarations
  const [currentOver, setCurrentOver] = useState(0);
  const [currentBall, setCurrentBall] = useState(1);
  const [striker, setStriker] = useState('');
  const [nonStriker, setNonStriker] = useState('');
  const [bowler, setBowler] = useState('');
  const [totalRuns, setTotalRuns] = useState(0);
  const [wickets, setWickets] = useState(0);
  const [isSaved, setIsSaved] = useState(false);
  const [unsavedRuns, setUnsavedRuns] = useState('');
  const [unsavedEvent, setUnsavedEvent] = useState('');
  const [currentInning, setCurrentInning] = useState(null);
  const [unsavedBallData, setUnsavedBallData] = useState(null);
  const [availableBatsmen, setAvailableBatsmen] = useState([]);
  const [availableBowlers, setAvailableBowlers] = useState([]);
  const [ballLog, setBallLog] = useState([]);
  const [savingBall, setSavingBall] = useState(false);
  const [overCompleted, setOverCompleted] = useState(false);
  const [targetRuns, setTargetRuns] = useState(null);
  const [runsToWin, setRunsToWin] = useState(null);
  const [ballsRemaining, setBallsRemaining] = useState(null);
  const [requiredRunRate, setRequiredRunRate] = useState(null);
  const [inningsComplete, setInningsComplete] = useState(false);
  const [currentFieldConfig, setCurrentFieldConfig] = useState(null);

  // Direct API calls with axios
  const apiGet = async (endpoint) => {
    console.log(`🔄 GET ${endpoint}`);
    try {
      const response = await axios.get(`${API_BASE_URL}${endpoint}`);
      console.log(`✅ GET ${endpoint} Success:`, response.data);
      return response;
    } catch (error) {
      console.error(`❌ GET ${endpoint} Error:`, error);
      throw error;
    }
  };

  const apiPost = async (endpoint, data) => {
    console.log(`🔄 POST ${endpoint}:`, data);
    try {
      const response = await axios.post(`${API_BASE_URL}${endpoint}`, data);
      console.log(`✅ POST ${endpoint} Success:`, response.data);
      return response;
    } catch (error) {
      console.error(`❌ POST ${endpoint} Error:`, error);
      throw error;
    }
  };

  const apiPut = async (endpoint, data) => {
    console.log(`🔄 PUT ${endpoint}:`, data);
    try {
      const response = await axios.put(`${API_BASE_URL}${endpoint}`, data);
      console.log(`✅ PUT ${endpoint} Success:`, response.data);
      return response;
    } catch (error) {
      console.error(`❌ PUT ${endpoint} Error:`, error);
      throw error;
    }
  };

  // Get innings by match ID
  const getInningsByMatch = async (matchId) => {
    return await apiGet(`/innings/?match_id=${matchId}`);
  };

  // Field configuration helpers
  const getFieldConfigurations = async (matchId, inningNumber) => {
    return await apiGet(`/field-configurations/?match_id=${matchId}&inning_number=${inningNumber}`);
  };

  const createFieldConfiguration = async (payload) => {
    return await apiPost('/field-configurations/', payload);
  };

  const updateFieldConfiguration = async (id, payload) => {
    return await apiPut(`/field-configurations/${id}/`, payload);
  };

  // Create batting record
  const createBattingRecord = async (battingData) => {
    return await apiPost('/batting-records/', battingData);
  };

  // Create bowling record
  const createBowlingRecord = async (bowlingData) => {
    return await apiPost('/bowling-records/', bowlingData);
  };

  // Fetch current inning data from backend
  const fetchCurrentInning = async () => {
    if (!matchConfig.id) {
      console.log('❌ No match ID available');
      return;
    }
    
    console.log(`📥 Fetching innings for match ${matchConfig.id}`);
    try {
      const response = await getInningsByMatch(matchConfig.id);
      let innings = [];
      
      // Handle different response formats
      if (Array.isArray(response.data)) {
        innings = response.data;
      } else if (response.data && response.data.results) {
        innings = response.data.results;
      } else if (response.data) {
        innings = [response.data];
      }
      
      console.log('✅ Innings data:', innings);

      if (innings.length > 0) {
        // Find current inning based on match status
        let currentInningData;
        if (matchConfig.status === 'inning1') {
          currentInningData = innings.find(inning => inning.inning_number === 1);
        } else if (matchConfig.status === 'inning2') {
          currentInningData = innings.find(inning => inning.inning_number === 2);
        } else {
          currentInningData = innings[0]; // fallback
        }
        
        if (currentInningData) {
          console.log('🎯 Current inning data:', currentInningData);
          setCurrentInning(currentInningData);
          setTotalRuns(currentInningData.total_runs || 0);
          setWickets(currentInningData.wickets || 0);
          setCurrentOver(currentInningData.current_over || 0);
          setCurrentBall((currentInningData.current_ball ?? 0));
          setInningsComplete(!!currentInningData.is_completed);
          updateAvailablePlayers(currentInningData);
          
          // Update players from inning data
          updatePlayersFromInning(currentInningData);
          
          // Update ball log
          updateBallLog(currentInningData);
        } else {
          console.log('❌ No current inning found');
        }
      } else {
        console.log('❌ No innings data available');
      }
    } catch (error) {
      console.error('❌ Error fetching innings data:', error);
    }
  };

  // Compute chase metrics for second innings
  useEffect(() => {
    try {
      if (!scorecard || !currentInning || !matchConfig?.overs) {
        setTargetRuns(null);
        setRunsToWin(null);
        setBallsRemaining(null);
        setRequiredRunRate(null);
        return;
      }

      // Identify innings scores
      const innings = Array.isArray(scorecard.innings) ? scorecard.innings : [];
      const inning1 = innings.find(i => i.inning_number === 1);
      const inning2 = innings.find(i => i.inning_number === 2);

      // Only compute during chase (second innings active)
      if (currentInning.inning_number === 2 && inning1) {
        const target = (inning1.total_runs || 0) + 1;
        const currentRuns = currentInning.total_runs || 0;
        const ballsBowled = (currentOver || 0) * 6 + Math.max(0, Math.min(5, (currentBall || 0)));
        const totalBalls = (matchConfig.overs || 20) * 6;
        const remaining = Math.max(0, totalBalls - ballsBowled);
        const need = Math.max(0, target - currentRuns);
        const reqRR = remaining > 0 ? parseFloat(((need / remaining) * 6).toFixed(2)) : 0;

        setTargetRuns(target);
        setRunsToWin(need);
        setBallsRemaining(remaining);
        setRequiredRunRate(reqRR);
      } else {
        setTargetRuns(null);
        setRunsToWin(null);
        setBallsRemaining(null);
        setRequiredRunRate(null);
      }
    } catch (e) {
      // noop
    }
  }, [scorecard, currentInning, currentOver, currentBall, matchConfig?.overs]);

  // Polling to keep UI in sync with backend
  useEffect(() => {
    let intervalId;
    if (matchConfig?.id) {
      intervalId = setInterval(async () => {
        try {
          if (onFetchMatchDetails) {
            await onFetchMatchDetails();
          }
          await fetchCurrentInning();
        } catch {}
      }, 3000);
    }
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [matchConfig?.id]);

  // Update players from inning data
  const updatePlayersFromInning = (inningData) => {
    console.log('🔄 Updating players from inning data:', inningData);
    
    // Set striker
    if (inningData.striker_name) {
      setStriker(inningData.striker_name);
    } else if (inningData.striker) {
      const strikerPlayer = findPlayerById(inningData.striker);
      if (strikerPlayer) {
        const strikerName = strikerPlayer.display_name || `${strikerPlayer.fname} ${strikerPlayer.lname}`;
        setStriker(strikerName);
        console.log(`🎯 Set striker: ${strikerName}`);
      }
    }

    // Set non-striker
    if (inningData.non_striker_name) {
      setNonStriker(inningData.non_striker_name);
    } else if (inningData.non_striker) {
      const nonStrikerPlayer = findPlayerById(inningData.non_striker);
      if (nonStrikerPlayer) {
        const nonStrikerName = nonStrikerPlayer.display_name || `${nonStrikerPlayer.fname} ${nonStrikerPlayer.lname}`;
        setNonStriker(nonStrikerName);
        console.log(`🎯 Set non-striker: ${nonStrikerName}`);
      }
    }

    // Set bowler
    if (inningData.bowler_name) {
      setBowler(inningData.bowler_name);
    } else if (inningData.current_bowler) {
      const bowlerPlayer = findPlayerById(inningData.current_bowler);
      if (bowlerPlayer) {
        const bowlerName = bowlerPlayer.display_name || `${bowlerPlayer.fname} ${bowlerPlayer.lname}`;
        setBowler(bowlerName);
        console.log(`🎯 Set bowler: ${bowlerName}`);
      }
    }
  };

  // Update ball log from inning data
  const updateBallLog = (inningData) => {
    let balls = [];
    
    // Extract balls from overs
    if (inningData.overs && Array.isArray(inningData.overs)) {
      inningData.overs.forEach(over => {
        if (over.balls && Array.isArray(over.balls)) {
          balls = balls.concat(over.balls.map(ball => ({
            ...ball,
            over: over.over_number
          })));
        }
      });
    }
    
    // Get last 10 balls, most recent first
    balls = balls.slice(-10).reverse();
    console.log('📝 Ball log updated:', balls);
    setBallLog(balls);
  };

  // Update available players from innings data
  const updateAvailablePlayers = (inningData) => {
    console.log('🔄 Updating available players from inning data');

    // Update batsmen
    if (inningData.batting_records && Array.isArray(inningData.batting_records)) {
      const batsmen = inningData.batting_records.map(record => ({
        id: record.player,
        name: record.player_name || `${record.player_fname} ${record.player_lname}`,
        runs: record.runs || 0,
        balls_faced: record.balls_faced || 0,
        is_out: record.is_out || false
      })).filter(player => !player.is_out);
      
      console.log('🎯 Available batsmen:', batsmen);
      setAvailableBatsmen(batsmen);
    }

    // Update bowlers
    if (inningData.bowling_records && Array.isArray(inningData.bowling_records)) {
      const bowlers = inningData.bowling_records.map(record => ({
        id: record.player,
        name: record.player_name || `${record.player_fname} ${record.player_lname}`,
        overs_bowled: record.overs_bowled || 0,
        wickets: record.wickets || 0,
        economy_rate: record.economy_rate || 0
      }));
      
      console.log('🎯 Available bowlers:', bowlers);
      setAvailableBowlers(bowlers);
    }
  };

  useEffect(() => {
    console.log('🚀 PlayingScreen mounted, fetching current inning');
    fetchCurrentInning();
  }, [matchConfig.id, matchConfig.status]);

  // Helper function to find player ID by name
  const findPlayerIdByName = (playerName) => {
    if (!playerName) {
      console.log('❌ No player name provided');
      return null;
    }
    
    console.log(`🔍 Finding player ID for: ${playerName}`);
    for (const teamKey in teams) {
      const team = teams[teamKey];
      if (team.players && Array.isArray(team.players)) {
        const player = team.players.find(p => 
          p.display_name === playerName || 
          `${p.fname} ${p.lname}` === playerName
        );
        if (player) {
          console.log(`✅ Found player: ${player.id} - ${playerName}`);
          return player.id;
        }
      }
    }
    console.log(`❌ Player not found: ${playerName}`);
    return null;
  };

  // Helper function to find player by ID
  const findPlayerById = (playerId) => {
    if (!playerId) {
      console.log('❌ No player ID provided');
      return null;
    }
    
    console.log(`🔍 Finding player by ID: ${playerId}`);
    for (const teamKey in teams) {
      const team = teams[teamKey];
      if (team.players && Array.isArray(team.players)) {
        const player = team.players.find(p => p.id === playerId);
        if (player) {
          console.log(`✅ Found player: ${player.display_name || `${player.fname} ${player.lname}`}`);
          return player;
        }
      }
    }
    console.log(`❌ Player not found with ID: ${playerId}`);
    return null;
  };

  // Ensure batting record exists for a player
  const ensureBattingRecordExists = async (playerName, inningId) => {
    console.log(`🔄 Ensuring batting record for ${playerName} in inning ${inningId}`);
    const playerId = findPlayerIdByName(playerName);
    if (!playerId) {
      console.error(`❌ Player not found: ${playerName}`);
      return false;
    }

    const existingRecord = availableBatsmen.find(batsman => 
      batsman.id === playerId && !batsman.is_out
    );

    if (!existingRecord) {
      try {
        const battingRecordData = {
          inning: inningId,
          player: playerId,
          runs: 0,
          balls_faced: 0,
          fours: 0,
          sixes: 0,
          strike_rate: 0.0,
          is_out: false,
          dismissal_type: '',
          fielder: null,
          bowler: null
        };

        console.log('📝 Creating batting record:', battingRecordData);
        await createBattingRecord(battingRecordData);
        console.log(`✅ Created batting record for ${playerName}`);
        await fetchCurrentInning();
        return true;
      } catch (error) {
        console.error(`❌ Error creating batting record for ${playerName}:`, error);
        return false;
      }
    }

    console.log(`✅ Batting record already exists for ${playerName}`);
    return true;
  };

  // Ensure bowling record exists for a player
  const ensureBowlingRecordExists = async (playerName, inningId) => {
    console.log(`🔄 Ensuring bowling record for ${playerName} in inning ${inningId}`);
    const playerId = findPlayerIdByName(playerName);
    if (!playerId) {
      console.error(`❌ Player not found: ${playerName}`);
      return false;
    }

    const existingRecord = availableBowlers.find(bowler => bowler.id === playerId);

    if (!existingRecord) {
      try {
        const bowlingRecordData = {
          inning: inningId,
          player: playerId,
          overs_bowled: 0.0,
          maidens: 0,
          runs_conceded: 0,
          wickets: 0,
          wides: 0,
          no_balls: 0,
          economy_rate: 0.0
        };

        console.log('📝 Creating bowling record:', bowlingRecordData);
        await createBowlingRecord(bowlingRecordData);
        console.log(`✅ Created bowling record for ${playerName}`);
        await fetchCurrentInning();
        return true;
      } catch (error) {
        console.error(`❌ Error creating bowling record for ${playerName}:`, error);
        return false;
      }
    }

    console.log(`✅ Bowling record already exists for ${playerName}`);
    return true;
  };

  const handleRunInput = (runs, eventType, ballData = null) => {
    console.log(`🎯 Run input: ${runs}, event: ${eventType}`, ballData);
    setUnsavedRuns(runs);
    setUnsavedEvent(eventType);
    setIsSaved(false);
    
    if (ballData) {
      setUnsavedBallData(ballData);
    } else {
      const basicBallData = {
        ball_number: currentBall,
        event: eventType,
        runs: parseInt(runs || 0),
        is_wicket: false,
        batsman: findPlayerIdByName(striker),
        bowler: findPlayerIdByName(bowler),
        is_extra: false,
        extra_type: '',
        extra_runs: 0
      };
      console.log('📝 Basic ball data:', basicBallData);
      setUnsavedBallData(basicBallData);
    }
  };

  const handleEventInput = (ballData) => {
    console.log('🎯 Event input:', ballData);
    setUnsavedEvent(ballData.event);
    setUnsavedRuns(ballData.runs || 0);
    
    // Convert player names to IDs for backend
    const processedBallData = {
      ...ballData,
      batsman: findPlayerIdByName(striker),
      bowler: findPlayerIdByName(bowler),
    };

    // Convert dismissed_batsman from name to ID if it exists
    if (ballData.dismissed_batsman) {
      processedBallData.dismissed_batsman = findPlayerIdByName(ballData.dismissed_batsman);
    }

    // Convert fielder from name to ID if it exists
    if (ballData.fielder) {
      processedBallData.fielder = findPlayerIdByName(ballData.fielder);
    }

    console.log('📝 Processed ball data:', processedBallData);
    setUnsavedBallData(processedBallData);
    setIsSaved(false);
  };

  const saveBall = async () => {
    if (!unsavedBallData || savingBall) {
      console.log('❌ Cannot save ball: no data or already saving');
      return;
    }
    
    console.log('💾 Saving ball...');
    setSavingBall(true);
    setOverCompleted(false);
    
    try {
      if (!currentInning) {
        console.log('🔄 No current inning, fetching...');
        await fetchCurrentInning();
        if (!currentInning) {
          throw new Error('No current inning found');
        }
      }

      // Ensure batting and bowling records exist
      if (striker) {
        await ensureBattingRecordExists(striker, currentInning.id);
      }
      if (bowler) {
        await ensureBowlingRecordExists(bowler, currentInning.id);
      }

      // Prepare ball data for backend
      const ballDataToSave = {
        inning_number: currentInning.inning_number || matchConfig.currentInnings || 1,
        over_number: currentOver,
        ball: {
          ...unsavedBallData,
          ball_number: currentBall,
          batsman: findPlayerIdByName(striker),
          bowler: findPlayerIdByName(bowler),
        }
      };

      // Remove undefined fields
      Object.keys(ballDataToSave.ball).forEach(key => {
        if (ballDataToSave.ball[key] === undefined) {
          delete ballDataToSave.ball[key];
        }
      });

      console.log("🎯 Final ball data to save:", ballDataToSave);

      // if (!ballDataToSave.ball.batsman) {
      //   throw new Error('Striker player ID not found');
      // }
      // if (!ballDataToSave.ball.bowler) {
      //   throw new Error('Bowler player ID not found');
      // }

      // Use the onAddBall prop from parent component
      const response = await onAddBall(ballDataToSave);
      console.log("✅ Ball saved successfully:", response);

      setIsSaved(true);
      setUnsavedBallData(null);
      
      // Upsert current field configuration along with ball save
      try {
        const inningNumber = ballDataToSave.inning_number;
        if (matchConfig?.id && inningNumber && currentFieldConfig) {
          const basePayload = {
            match_id: matchConfig.id,
            inning_number: inningNumber,
            batsman_type: currentFieldConfig.batsman_type,
            bowler_type: currentFieldConfig.bowler_type,
            power_play: currentFieldConfig.power_play,
            field_preset: currentFieldConfig.field_preset,
            fielders: currentFieldConfig.fielders,
            bowler: currentFieldConfig.bowler,
            ball_trajectory: currentFieldConfig.ball_trajectory || null,
            timestamp: new Date().toISOString()
          };

          // Check if a config exists; if not, create it. If exists, update.
          let existing = null;
          try {
            const res = await getFieldConfigurations(matchConfig.id, inningNumber);
            const list = res?.data?.results || res?.data || [];
            if (Array.isArray(list) && list.length > 0) existing = list[0];
          } catch {}

          if (!existing || !existing.id) {
            await createFieldConfiguration(basePayload);
          } else {
            await updateFieldConfiguration(existing.id, basePayload);
          }
        }
      } catch (e) {
        console.error('❌ Error saving field configuration with ball:', e);
      }

      // Refresh match details
      if (onFetchMatchDetails) {
        await onFetchMatchDetails();
      }
      
    } catch (error) {
      console.error('❌ Error saving ball:', error);
      // console.error('❌ Error details:', error.response?.data);
      if (error.response?.data?.error === "Over is already completed" || error.response?.data?.error?.includes("completed")) {
        setOverCompleted(true);
        await fetchCurrentInning();
      }
    }
    
    setSavingBall(false);
  };

  const nextBall = () => {
    console.log('⏭️ Moving to next ball');
    setUnsavedRuns('');
    setUnsavedEvent('');
    setUnsavedBallData(null);
    setIsSaved(false);
    setOverCompleted(false);
    // Don't manually update over/ball - let backend handle this
  };

  const handlePlayersUpdate = async ({ striker: newStriker, nonStriker: newNonStriker, bowler: newBowler }) => {
    console.log('🔄 Updating players:', { newStriker, newNonStriker, newBowler });
    
    if (newStriker && newStriker !== striker) {
      setStriker(newStriker);
      if (currentInning) {
        await ensureBattingRecordExists(newStriker, currentInning.id);
      }
    }
    
    if (newNonStriker && newNonStriker !== nonStriker) {
      setNonStriker(newNonStriker);
      if (currentInning) {
        await ensureBattingRecordExists(newNonStriker, currentInning.id);
      }
    }
    
    if (newBowler && newBowler !== bowler) {
      setBowler(newBowler);
      if (currentInning) {
        await ensureBowlingRecordExists(newBowler, currentInning.id);
      }
    }

    // Update players on backend if function provided
    if (onUpdatePlayers && currentInning) {
      const updateData = {
        inning_number: currentInning.inning_number || 1
      };
      
      if (newStriker) updateData.striker = findPlayerIdByName(newStriker);
      if (newNonStriker) updateData.non_striker = findPlayerIdByName(newNonStriker);
      if (newBowler) updateData.current_bowler = findPlayerIdByName(newBowler);
      
      try {
        await onUpdatePlayers(updateData);
        console.log('✅ Players updated on backend');
      } catch (error) {
        console.error('❌ Error updating players on backend:', error);
      }
    }
  };

  return (
    <div className="bg-gray-50 flex flex-col min-h-screen">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-800 to-slate-900 text-white px-6 py-4 shadow-lg">
        <div className="flex items-center justify-between">
          <div className="text-sm">
            {teams.team1.name} <span style={{color:'red'}}> vs  </span> {teams.team2.name} • {new Date().toLocaleDateString()} • {matchConfig.venue} • {matchConfig.matchType}
          </div>
          <div className="flex items-center space-x-4">
            <button
              onClick={onOpenPlayerManagement}
              className="flex items-center space-x-2 bg-blue-600 px-3 py-2 rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Users className="w-4 h-4" />
              <span>Players</span>
            </button>
            <button
              onClick={onFinishMatch}
              className="flex items-center space-x-2 bg-red-600 px-3 py-2 rounded-lg hover:bg-red-700 transition-colors"
            >
              <Trophy className="w-4 h-4" />
              <span>End Match</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 p-6 overflow-hidden">
        <ScoreHeader
          matchConfig={matchConfig}
          teams={teams}
          striker={striker}
          setStriker={setStriker}
          nonStriker={nonStriker}
          setNonStriker={setNonStriker}
          bowler={bowler}
          setBowler={setBowler}
          totalRuns={totalRuns}
          wickets={wickets}
          currentOver={currentOver}
          currentBall={currentBall}
          targetRuns={targetRuns}
          runsToWin={runsToWin}
          ballsRemaining={ballsRemaining}
          requiredRunRate={requiredRunRate}
          onOverChange={(overNumber, ballNumber) => {
            setCurrentOver(overNumber);
            setCurrentBall(ballNumber);
          }}
        />

        {/* Main Playing Area */}
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
          <div>
            <BallInputPanel
              unsavedRuns={unsavedRuns}
              unsavedEvent={unsavedEvent}
              isSaved={isSaved}
              onRunInput={handleRunInput}
              onEventInput={handleEventInput}
              onSaveBall={saveBall}
              onNextBall={nextBall}
              teams={teams}
              striker={striker}
              nonStriker={nonStriker}
              bowler={bowler}
              matchConfig={matchConfig}
              onPlayersUpdate={handlePlayersUpdate}
              currentOver={currentOver}
              currentBall={currentBall}
              availableBatsmen={availableBatsmen}
              availableBowlers={availableBowlers}
              disabled={savingBall || overCompleted || inningsComplete || (ballsRemaining !== null && ballsRemaining <= 0)}
            />
            {savingBall && (
              <div className="text-blue-600 text-sm mt-2">Saving ball, please wait...</div>
            )}
            {overCompleted && (
              <div className="text-red-600 text-sm mt-2">Over is completed. Waiting for backend to update over/ball numbers...</div>
            )}
          </div>
          <div className="xl:col-span-3 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <CricketFieldingTracker
              matchConfig={matchConfig}
              teams={teams}
              onFieldChange={setCurrentFieldConfig}
            />
            {/* Ball Event Log */}
            <div className="bg-white rounded-xl shadow p-4 mt-6">
              <div className="font-bold text-lg mb-2">Recent Balls</div>
              <ul className="text-sm space-y-1">
                {ballLog.length === 0 && <li className="text-gray-400">No balls yet.</li>}
                {ballLog.map((ball, idx) => (
                  <li key={idx} className="flex justify-between">
                    <span className="font-mono">Over {ball.over} Ball {ball.ball_number}</span>
                    <span>{ball.batsman_name} vs {ball.bowler_name}</span>
                    <span>{ball.event} {ball.runs}{ball.is_wicket ? ' WICKET' : ''}{ball.is_extra ? ` (${ball.extra_type} ${ball.extra_runs})` : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PlayingScreen;