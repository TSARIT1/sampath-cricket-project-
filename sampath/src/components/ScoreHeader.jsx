// src/components/ScoreHeader.jsx
import React, { useState, useEffect } from 'react';
import { RotateCcw, ChevronLeft, ChevronRight, Play, Pause, RefreshCw } from 'lucide-react';
import axios from 'axios';

// API Base URL - adjust according to your Django server
const API_BASE_URL = 'http://127.0.0.1:8000/api';

const ScoreHeader = ({
  matchConfig,
  teams,
  striker,
  setStriker,
  nonStriker,
  setNonStriker,
  bowler,
  setBowler,
  totalRuns,
  wickets,
  currentOver,
  currentBall,
  onOverChange,
  targetRuns,
  runsToWin,
  ballsRemaining,
  requiredRunRate
}) => {
  const team1 = teams.team1;
  const team2 = teams.team2;

  const [overs, setOvers] = useState([]);
  const [currentOverIndex, setCurrentOverIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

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

  // Get overs by match ID (through innings)
  const getOvers = async (matchId) => {
    console.log(`📥 Fetching overs for match ${matchId}`);
    
    try {
      // First get innings for the match
      const inningsResponse = await apiGet(`/innings/?match_id=${matchId}`);
      let innings = [];
      
      // Handle different response formats
      if (Array.isArray(inningsResponse.data)) {
        innings = inningsResponse.data;
      } else if (inningsResponse.data && inningsResponse.data.results) {
        innings = inningsResponse.data.results;
      } else if (inningsResponse.data) {
        innings = [inningsResponse.data];
      }

      console.log('✅ Innings data:', innings);

      if (innings.length === 0) {
        console.log('❌ No innings found for match');
        return [];
      }

      // Get current inning
      let currentInning;
      if (matchConfig.status === 'inning1') {
        currentInning = innings.find(inning => inning.inning_number === 1);
      } else if (matchConfig.status === 'inning2') {
        currentInning = innings.find(inning => inning.inning_number === 2);
      } else {
        currentInning = innings[0]; // fallback
      }

      if (!currentInning) {
        console.log('❌ No current inning found');
        return [];
      }

      console.log('🎯 Current inning:', currentInning);

      // Update current over/ball from inning to sync UI
      const latestOver = currentInning.current_over || 0;
      const latestBall = currentInning.current_ball || 1;
      if (onOverChange) {
        onOverChange(latestOver, latestBall);
      }

      // Get overs for this inning
      // Note: This depends on your API structure - you might need to adjust this
      if (currentInning.overs && Array.isArray(currentInning.overs)) {
        console.log('✅ Found overs in inning data:', currentInning.overs);
        return currentInning.overs;
      } else {
        // If overs are not included in inning data, you might need a separate endpoint
        console.log('ℹ️ No overs data in inning response, using empty array');
        return [];
      }

    } catch (error) {
      console.error('❌ Error fetching overs:', error);
      return [];
    }
  };

  // Get batsmen from the batting team based on toss decision
  const getBattingTeam = () => {
    if (!matchConfig.tossWinner || !matchConfig.tossDecision) {
      console.log('❌ No toss information available');
      return team1; // fallback to team1
    }

    console.log('🎯 Determining batting team:', {
      tossWinner: matchConfig.tossWinner,
      tossDecision: matchConfig.tossDecision,
      currentInnings: matchConfig.currentInnings
    });

    if (matchConfig.currentInnings === 1) {
      const battingTeam = matchConfig.tossDecision === 'bat' ? 
        (matchConfig.tossWinner === 'team1' ? team1 : team2) :
        (matchConfig.tossWinner === 'team1' ? team2 : team1);
      console.log('🏏 Inning 1 batting team:', battingTeam.name);
      return battingTeam;
    } else {
      const battingTeam = matchConfig.tossDecision === 'bat' ? 
        (matchConfig.tossWinner === 'team1' ? team2 : team1) :
        (matchConfig.tossWinner === 'team1' ? team1 : team2);
      console.log('🏏 Inning 2 batting team:', battingTeam.name);
      return battingTeam;
    }
  };

  // Get bowling team
  const getBowlingTeam = () => {
    const battingTeam = getBattingTeam();
    const bowlingTeam = battingTeam.id === team1.id ? team2 : team1;
    console.log('🎯 Bowling team:', bowlingTeam.name);
    return bowlingTeam;
  };

  const battingTeam = getBattingTeam();
  const bowlingTeam = getBowlingTeam();

  const batsmen = battingTeam.players?.filter(p => 
    p.role === 'batsman' || p.role === 'allrounder' || p.role === 'wicketkeeper'
  ) || [];

  const bowlers = bowlingTeam.players?.filter(p => 
    p.role === 'bowler' || p.role === 'allrounder'
  ) || [];

  console.log('👥 Available players:', {
    batsmen: batsmen.length,
    bowlers: bowlers.length,
    battingTeam: battingTeam.name,
    bowlingTeam: bowlingTeam.name
  });

  // Fetch overs data
  const fetchOvers = async () => {
    if (!matchConfig.id) {
      console.log('❌ No match ID available for fetching overs');
      return;
    }
    
    console.log('🔄 Fetching overs data...');
    setIsLoading(true);
    try {
      const oversData = await getOvers(matchConfig.id);
      console.log('✅ Overs data received:', oversData);
      setOvers(oversData);
      
      // Set current over index based on current over number
      const currentIndex = oversData.findIndex(over => over.over_number === currentOver);
      if (currentIndex !== -1) {
        console.log(`🎯 Setting current over index to ${currentIndex} for over ${currentOver}`);
        setCurrentOverIndex(currentIndex);
      } else if (oversData.length > 0) {
        // Fallback: set to last over
        const lastIndex = oversData.length - 1;
        console.log(`🎯 Over ${currentOver} not found, setting to last over index ${lastIndex}`);
        setCurrentOverIndex(lastIndex);
      }
    } catch (error) {
      console.error('❌ Error fetching overs:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getTossInfo = () => {
    if (!matchConfig.tossWinner || !matchConfig.tossDecision) {
      console.log('❌ No toss information available');
      return 'Toss not decided yet';
    }
    
    const tossWinnerTeam = matchConfig.tossWinner === 'team1' ? team1 : team2;
    const tossInfo = `${tossWinnerTeam.name} won toss, chose to ${matchConfig.tossDecision}`;
    console.log('🎯 Toss info:', tossInfo);
    return tossInfo;
  };

  const calculateRunRate = () => {
    const totalBalls = (currentOver - 1) * 6 + currentBall;
    if (totalBalls === 0) return '0.00';
    const runRate = ((totalRuns / totalBalls) * 6).toFixed(2);
    console.log(`📊 Run rate: ${runRate} (${totalRuns} runs / ${totalBalls} balls)`);
    return runRate;
  };

  const calculateRequiredRunRate = () => {
    if (typeof requiredRunRate === 'number') return requiredRunRate.toFixed(2);
    const totalBalls = (matchConfig.overs || 20) * 6;
    const rem = totalBalls - (((currentOver || 0)) * 6 + (currentBall || 0));
    if (rem <= 0) return '0.00';
    return ((totalRuns / rem) * 6).toFixed(2);
  };

  const getBatsmanInfo = (batsmanName) => {
    if (!batsmanName) return '';
    
    const batsman = batsmen.find(p => 
      p.display_name === batsmanName || `${p.fname} ${p.lname}` === batsmanName
    );
    if (!batsman) {
      console.log(`❌ Batsman not found: ${batsmanName}`);
      return '';
    }
    
    const handed = batsman.left_handed ? 'Left-handed' : 'Right-handed';
    const info = `${handed} ${batsman.role}`;
    console.log(`👤 Batsman info for ${batsmanName}:`, info);
    return info;
  };

  const getBowlerInfo = (bowlerName) => {
    if (!bowlerName) return '';
    
    const bowlerInfo = bowlers.find(p => 
      p.display_name === bowlerName || `${p.fname} ${p.lname}` === bowlerName
    );
    if (!bowlerInfo) {
      console.log(`❌ Bowler not found: ${bowlerName}`);
      return '';
    }
    
    const bowlerType = bowlerInfo.bowler_type ? 
      `${bowlerInfo.bowler_type.charAt(0).toUpperCase() + bowlerInfo.bowler_type.slice(1)}` : '';
    const info = `${bowlerType} ${bowlerInfo.role}`.trim();
    console.log(`👤 Bowler info for ${bowlerName}:`, info);
    return info;
  };

  const handlePreviousOver = () => {
    console.log('⏮️ Previous over clicked');
    if (currentOverIndex > 0) {
      const newIndex = currentOverIndex - 1;
      setCurrentOverIndex(newIndex);
      const over = overs[newIndex];
      if (onOverChange && over) {
        console.log(`🎯 Moving to previous over: ${over.over_number}`);
        onOverChange(over.over_number, 0); // Start of previous over
      }
    } else {
      console.log('❌ Already at first over');
    }
  };

  const handleNextOver = () => {
    console.log('⏭️ Next over clicked');
    if (currentOverIndex < overs.length - 1) {
      const newIndex = currentOverIndex + 1;
      setCurrentOverIndex(newIndex);
      const over = overs[newIndex];
      if (onOverChange && over) {
        console.log(`🎯 Moving to next over: ${over.over_number}`);
        onOverChange(over.over_number, 0); // Start of next over
      }
    } else {
      console.log('❌ Already at last over');
    }
  };

  const getOverSummary = (over) => {
    if (!over) {
      console.log('❌ No over data provided');
      return '0';
    }
    
    const runs = over.total_runs || over.runs || 0;
    console.log(`📊 Over ${over.over_number} summary: ${runs} runs`);
    return runs;
  };

  const getCurrentOverBalls = () => {
    const currentOverData = overs[currentOverIndex];
    if (!currentOverData) {
      console.log('❌ No current over data available');
      return [];
    }
    
    console.log('🎯 Current over data:', currentOverData);
    
    // Check if balls data is available in the over
    if (currentOverData.balls && Array.isArray(currentOverData.balls)) {
      console.log(`✅ Found ${currentOverData.balls.length} balls in over ${currentOverData.over_number}`);
      return currentOverData.balls.map(ball => ({
        ball_number: ball.ball_number,
        runs: ball.runs || 0,
        is_wicket: ball.is_wicket || false
      }));
    } else {
      // Fallback: create mock balls data
      console.log('ℹ️ No balls data in over, creating mock data');
      return Array.from({ length: 6 }, (_, i) => ({
        ball_number: i + 1,
        runs: 0,
        is_wicket: false
      }));
    }
  };

  useEffect(() => {
    console.log('🚀 ScoreHeader mounted, fetching overs data');
    fetchOvers();
  }, [matchConfig.id, matchConfig.currentInnings]);

  useEffect(() => {
    // Update current over index when currentOver changes
    if (currentOver && overs.length > 0) {
      const newIndex = overs.findIndex(over => over.over_number === currentOver);
      if (newIndex !== -1 && newIndex !== currentOverIndex) {
        console.log(`🔄 Updating current over index to ${newIndex} for over ${currentOver}`);
        setCurrentOverIndex(newIndex);
      }
    }
  }, [currentOver, overs]);

  const displayOver = matchConfig.status === 'not_started' ? 0 : (currentOver || 0);
const displayBall = matchConfig.status === 'not_started' ? 1 : (currentBall || 1);


  return (
    <div className="mb-6">
      {/* Main Score Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex-1">
          <div className="flex items-center space-x-4 mb-3">
            <h1 className="text-3xl font-bold text-gray-800">
              {battingTeam.name}
              {battingTeam.short_name && (
                <span className="text-lg text-gray-600 ml-2">({battingTeam.short_name})</span>
              )}
            </h1>
            <div className="flex items-center space-x-2 bg-blue-100 px-3 py-1 rounded-full">
              <span className="text-sm font-semibold text-blue-800">Innings {matchConfig.currentInnings || 1}</span>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-4 text-sm">
            {/* Striker Selection */}
            <div className="flex items-center space-x-2">
              <span className="text-gray-600 font-medium">Striker:</span>
              <select 
                value={striker} 
                onChange={(e) => setStriker(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-2 font-semibold bg-yellow-100 text-gray-800 focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors min-w-[180px]"
              >
                <option value="">Select Striker</option>
                {batsmen.map(p => (
                  <option key={p.id} value={p.display_name || `${p.fname} ${p.lname}`}>
                    {p.display_name || `${p.fname} ${p.lname}`}
                    {p.jersey_number && ` (#${p.jersey_number})`}
                  </option>
                ))}
              </select>
            </div>

            {/* Non-Striker Selection */}
            <div className="flex items-center space-x-2">
              <span className="text-gray-600 font-medium">Non-Striker:</span>
              <select 
                value={nonStriker} 
                onChange={(e) => setNonStriker(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-2 font-semibold bg-blue-100 text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors min-w-[180px]"
              >
                <option value="">Select Non-Striker</option>
                {batsmen.map(p => (
                  <option key={p.id} value={p.display_name || `${p.fname} ${p.lname}`}>
                    {p.display_name || `${p.fname} ${p.lname}`}
                    {p.jersey_number && ` (#${p.jersey_number})`}
                  </option>
                ))}
              </select>
            </div>

            {/* Swap Button */}
            <button 
              onClick={() => {
                console.log('🔄 Swapping striker and non-striker');
                const temp = striker;
                setStriker(nonStriker);
                setNonStriker(temp);
              }}
              disabled={!striker || !nonStriker}
              className={`flex items-center space-x-2 px-3 py-2 rounded-lg transition-all ${
                !striker || !nonStriker
                  ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                  : 'bg-green-500 text-white hover:bg-green-600 shadow-sm'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              <span className="font-medium">Swap</span>
            </button>

            {/* Bowler Selection */}
            <div className="flex items-center space-x-2">
              <span className="text-gray-600 font-medium">Bowler:</span>
              <select 
                value={bowler} 
                onChange={(e) => setBowler(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-2 font-semibold bg-red-100 text-gray-800 focus:ring-2 focus:ring-red-500 focus:border-red-500 transition-colors min-w-[180px]"
              >
                <option value="">Select Bowler</option>
                {bowlers.map(p => (
                  <option key={p.id} value={p.display_name || `${p.fname} ${p.lname}`}>
                    {p.display_name || `${p.fname} ${p.lname}`}
                    {p.jersey_number && ` (#${p.jersey_number})`}
                    {p.bowler_type && ` - ${p.bowler_type}`}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Score Display */}
        <div className="text-right">
          <div className="text-3xl font-bold text-gray-800 mb-1">
            {totalRuns || 0}<span className="text-2xl text-gray-600 mx-1">/</span>{wickets || 0}
          </div>
          <div className="text-base text-gray-600 font-semibold">
            {displayOver}.{displayBall}  <span className="text-gray-400">/ {matchConfig.overs || 20} ov</span>
          </div>
          <div className="text-xs text-gray-500 mt-1">
            {getTossInfo()}
          </div>
          {targetRuns !== null && (
            <div className="text-xs text-green-700 mt-1">
              Target {targetRuns} • Need {Math.max(0, runsToWin || 0)} off {Math.max(0, ballsRemaining || 0)} • Req RR {calculateRequiredRunRate()}
            </div>
          )}
        </div>
      </div>

      {/* Enhanced Over Navigation */}
      <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
        {/* Current Over Header */}
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2">
                <button 
                  onClick={handlePreviousOver}
                  disabled={currentOverIndex === 0 || isLoading}
                  className={`p-2 rounded-lg transition-all ${
                    currentOverIndex === 0 || isLoading
                      ? 'bg-blue-400 text-blue-200 cursor-not-allowed'
                      : 'bg-white text-blue-600 hover:bg-blue-50 shadow-sm'
                  }`}
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                
                <div className="text-white text-center">
                  <div className="text-lg font-bold">OVER {currentOver || 0}.{currentBall || 1}</div>
                  <div className="text-blue-200 text-xs">
                    {overs.length > 0 ? `Over ${currentOverIndex + 1} of ${overs.length}` : 'No overs data'}
                  </div>
                </div>

                <button 
                  onClick={handleNextOver}
                  disabled={currentOverIndex >= overs.length - 1 || isLoading}
                  className={`p-2 rounded-lg transition-all ${
                    currentOverIndex >= overs.length - 1 || isLoading
                      ? 'bg-blue-400 text-blue-200 cursor-not-allowed'
                      : 'bg-white text-blue-600 hover:bg-blue-50 shadow-sm'
                  }`}
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              <button 
                onClick={fetchOvers}
                disabled={isLoading}
                className="flex items-center space-x-2 px-3 py-2 bg-white text-blue-600 rounded-lg hover:bg-blue-50 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                <span className="font-medium">Refresh</span>
              </button>
            </div>

            <div className="flex items-center space-x-6 text-white">
              {/* Run Rate */}
              <div className="text-center">
                <div className="text-sm text-blue-200">Current RR</div>
                <div className="text-xl font-bold">{calculateRunRate()}</div>
              </div>

              {/* Required Run Rate */}
              <div className="text-center">
                <div className="text-sm text-blue-200">Required RR</div>
                <div className="text-xl font-bold">{calculateRequiredRunRate()}</div>
              </div>

              {/* Projected Score */}
              <div className="text-center">
                <div className="text-sm text-blue-200">Projected</div>
                <div className="text-xl font-bold">
                  {Math.round(totalRuns * (matchConfig.overs * 6) / Math.max(1, (currentOver - 1) * 6 + currentBall)) || 0}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Over Balls Display */}
        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-800">Current Over</h3>
            {overs[currentOverIndex] && (
              <div className="flex items-center space-x-2">
                <span className="text-sm text-gray-600">Runs in this over:</span>
                <span className="px-1 py-1 bg-green-100 text-green-800 rounded-full font-bold">
                  {getOverSummary(overs[currentOverIndex])}
                </span>
              </div>
            )}
          </div>

          {/* Balls Grid */}
          <div className="grid grid-cols-6 gap-0.5 mb-3">
  {getCurrentOverBalls().map((ball, index) => (
    <div
      key={index}
      className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs border transition-all ${
        ball.is_wicket
          ? 'bg-red-500 text-white border-red-600'
          : ball.runs > 0
          ? 'bg-green-500 text-white border-green-600'
          : 'bg-gray-100 text-gray-700 border-gray-300'
      } ${index + 1 === currentBall ? 'ring-1 ring-blue-500 ring-offset-1' : ''}`}
    >
      {ball.is_wicket ? 'W' : ball.runs || '0'} 
    </div>
  ))}
</div>

          {/* Previous Overs Summary */}
          {overs.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-600 mb-2">Recent Overs</h4>
              <div className="flex flex-wrap gap-2">
                {overs.slice(Math.max(0, currentOverIndex - 3), currentOverIndex).map((over, index) => (
                  <div
                    key={over.id || index}
                    className={`px-3 py-1 rounded-full text-sm font-medium ${
                      over.over_number === currentOver
                        ? 'bg-blue-100 text-blue-800 border border-blue-300'
                        : 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {over.over_number}: {getOverSummary(over)}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Player Info Bar */}
      <div className="flex items-center justify-between mt-4 p-4 bg-gray-50 rounded-lg">
        {/* Striker Info */}
        {striker && (
          <div className="flex items-center space-x-4">
            <div className="text-sm">
              <div className="font-semibold text-gray-800">🏏 {striker}</div>
              <div className="text-gray-600 text-xs">
                {getBatsmanInfo(striker)}
              </div>
            </div>
          </div>
        )}

        {/* Bowler Info */}
        {bowler && (
          <div className="flex items-center space-x-4">
            <div className="text-sm text-right">
              <div className="font-semibold text-gray-800">🎯 {bowler}</div>
              <div className="text-gray-600 text-xs">
                {getBowlerInfo(bowler)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ScoreHeader;