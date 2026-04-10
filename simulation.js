/**
 * ============================================================
 *  AIRPORT DISCRETE EVENT SIMULATION ENGINE
 *  Gestión Operativa de un Aeropuerto bajo Condiciones Climáticas
 * ============================================================
 */

// ===== UTILITY: Seeded Random & Distributions =====
class Random {
  constructor(seed = Date.now()) {
    this.seed = seed;
  }
  next() {
    this.seed = (this.seed * 16807 + 0) % 2147483647;
    return this.seed / 2147483647;
  }
  // Exponential distribution (inter-arrival times)
  exponential(rate) {
    return -Math.log(1 - this.next()) / rate;
  }
  // Poisson (number of events in interval)
  poisson(lambda) {
    let L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= this.next();
    } while (p > L);
    return k - 1;
  }
  // Uniform
  uniform(min, max) {
    return min + this.next() * (max - min);
  }
  // Normal (Box-Muller)
  normal(mean, std) {
    const u1 = this.next();
    const u2 = this.next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * std;
  }
  // Triangular
  triangular(min, mode, max) {
    const u = this.next();
    const fc = (mode - min) / (max - min);
    if (u < fc) {
      return min + Math.sqrt(u * (max - min) * (mode - min));
    } else {
      return max - Math.sqrt((1 - u) * (max - min) * (max - mode));
    }
  }
}

// ===== FLIGHT CLASS =====
class Flight {
  static _idCounter = 0;
  static reset() { Flight._idCounter = 0; }

  constructor(params) {
    this.id = ++Flight._idCounter;
    this.callsign = params.callsign || `FL${String(this.id).padStart(4, '0')}`;
    this.type = params.type; // 'arrival' | 'departure'
    this.scheduledTime = params.scheduledTime; // minutes from sim start
    this.airline = params.airline || 'GEN';
    this.origin = params.origin || '???';
    this.destination = params.destination || '???';
    
    // State
    this.status = 'scheduled'; // scheduled, approaching, holding, landing, landed, takeoff, departed, diverted, cancelled
    this.assignedAirport = 'main'; // 'main' | 'contingency'
    this.assignedRunway = null;
    this.actualTime = null;
    this.waitTime = 0;
    this.holdingTime = 0;
    this.fuelRemaining = params.fuelRemaining || 100; // percentage
    this.fuelBurnRate = params.fuelBurnRate || 0.5; // % per minute while holding
    this.diverted = false;
    this.cancelled = false;
    this.divertTime = null;
    this.cancelTime = null;
    this.completionTime = null;
    this.processingTime = params.processingTime || 3; // minutes to use runway
  }
}

// ===== RUNWAY CLASS =====
class Runway {
  constructor(name, airport) {
    this.name = name;
    this.airport = airport;
    this.operational = true;
    this.currentFlight = null;
    this.busyUntil = 0;
    this.totalOperations = 0;
    this.totalBusyTime = 0;
  }

  isAvailable(currentTime) {
    return this.operational && currentTime >= this.busyUntil;
  }

  assignFlight(flight, currentTime) {
    this.currentFlight = flight;
    this.busyUntil = currentTime + flight.processingTime;
    this.totalOperations++;
    this.totalBusyTime += flight.processingTime;
  }

  release() {
    this.currentFlight = null;
  }
}

// ===== HURRICANE CLASS =====
class Hurricane {
  constructor(params) {
    this.id = params.id;
    this.name = params.name;
    this.startTime = params.startTime; // minutes
    this.duration = params.duration; // minutes
    this.intensity = params.intensity; // 1-5 (Saffir-Simpson)
    this.recoveryTime = params.recoveryTime; // minutes after hurricane ends
    this.endTime = this.startTime + this.duration;
    this.recoveryEndTime = this.endTime + this.recoveryTime;
    this.active = false;
    this.recovering = false;
  }

  getStatus(currentTime) {
    if (currentTime >= this.startTime && currentTime < this.endTime) {
      return 'active';
    } else if (currentTime >= this.endTime && currentTime < this.recoveryEndTime) {
      return 'recovering';
    }
    return 'inactive';
  }

  // Returns runway availability factor (0 = all closed, 1 = all open)
  getRunwayFactor(currentTime) {
    const status = this.getStatus(currentTime);
    if (status === 'active') {
      if (this.intensity >= 4) return 0; // Cat 4-5: all runways closed
      if (this.intensity === 3) return 0; // Cat 3: all closed
      if (this.intensity === 2) return 0.5; // Cat 2: partial (1 runway)
      return 0.5; // Cat 1: partial
    }
    if (status === 'recovering') {
      const recoveryProgress = (currentTime - this.endTime) / this.recoveryTime;
      if (recoveryProgress < 0.3) return 0.5; // Only 1 runway
      return 1;
    }
    return 1;
  }
}

// ===== EVENT QUEUE (Priority Queue) =====
class EventQueue {
  constructor() {
    this.events = [];
  }

  schedule(event) {
    // Insert maintaining sorted order
    let i = this.events.length;
    while (i > 0 && this.events[i - 1].time > event.time) {
      i--;
    }
    this.events.splice(i, 0, event);
  }

  next() {
    return this.events.shift();
  }

  peek() {
    return this.events[0] || null;
  }

  isEmpty() {
    return this.events.length === 0;
  }

  clear() {
    this.events = [];
  }

  get size() {
    return this.events.length;
  }
}

// ===== SIMULATION STATISTICS =====
class SimStats {
  constructor() {
    this.reset();
  }

  reset() {
    this.totalFlights = 0;
    this.arrivals = 0;
    this.departures = 0;
    this.completed = 0;
    this.cancelled = 0;
    this.diverted = 0;
    this.totalWaitTime = 0;
    this.totalHoldingTime = 0;
    this.maxWaitTime = 0;
    this.totalFuelBurned = 0;
    this.mainAirportOps = 0;
    this.contingencyAirportOps = 0;
    this.hurricaneEvents = 0;
    this.totalHurricaneDuration = 0;
    
    // Time series data
    this.queueLengthHistory = []; // {time, mainQueue, contQueue}
    this.waitTimeHistory = []; // {time, avgWait}
    this.flightStatusHistory = []; // {time, completed, cancelled, diverted}
    this.runwayUtilHistory = []; // {time, main1, main2, cont1}
    this.fuelHistory = []; // {time, avgFuel}
    this.throughputHistory = []; // {time, landings, takeoffs}

    // Per-hour stats
    this.hourlyStats = {};
  }

  addHourlyStat(hour, key, value) {
    if (!this.hourlyStats[hour]) {
      this.hourlyStats[hour] = {
        completed: 0, cancelled: 0, diverted: 0, 
        waitTime: 0, flights: 0
      };
    }
    this.hourlyStats[hour][key] = (this.hourlyStats[hour][key] || 0) + value;
  }

  getAverageWaitTime() {
    return this.completed > 0 ? this.totalWaitTime / this.completed : 0;
  }

  getCancellationRate() {
    return this.totalFlights > 0 ? (this.cancelled / this.totalFlights) * 100 : 0;
  }

  getDiversionRate() {
    return this.totalFlights > 0 ? (this.diverted / this.totalFlights) * 100 : 0;
  }
}

// ===== POLICY: WEATHER-BASED =====
const PolicyWeatherBased = {
  name: 'Pronóstico Meteorológico',
  description: 'Desvía vuelos al aeropuerto de contingencia cuando hay huracán activo o pronóstico adverso',
  
  shouldDivert(flight, simState) {
    const { currentTime, hurricanes, contingencyOpen, mainRunwayFactor } = simState;
    
    // Check if any hurricane is active or approaching
    let hurricaneActive = false;
    let hurricaneApproaching = false;
    
    for (const h of hurricanes) {
      const status = h.getStatus(currentTime);
      if (status === 'active') hurricaneActive = true;
      // Look ahead 30 minutes
      const futureStatus = h.getStatus(currentTime + 30);
      if (futureStatus === 'active' && status === 'inactive') hurricaneApproaching = true;
    }
    
    if (hurricaneActive && contingencyOpen) {
      return { divert: true, reason: 'Huracán activo - desvío por pronóstico' };
    }
    
    if (hurricaneApproaching && contingencyOpen) {
      return { divert: true, reason: 'Huracán inminente - desvío preventivo' };
    }
    
    // If recovering and contingency is open, consider diverting if queue is long
    if (mainRunwayFactor < 1 && contingencyOpen) {
      return { divert: true, reason: 'Pistas en recuperación - desvío' };
    }
    
    return { divert: false };
  },
  
  shouldCancel(flight, simState) {
    const { contingencyOpen, mainRunwayFactor } = simState;
    
    // Cancel if both airports unavailable
    if (mainRunwayFactor === 0 && !contingencyOpen) {
      return { cancel: true, reason: 'Sin aeropuertos disponibles' };
    }
    
    // Cancel if holding too long
    if (flight.holdingTime > 45) {
      return { cancel: true, reason: 'Tiempo de espera excesivo' };
    }
    
    // Cancel if fuel critical
    if (flight.fuelRemaining < 10) {
      return { cancel: true, reason: 'Combustible crítico - cancelación de emergencia' };
    }
    
    return { cancel: false };
  }
};

// ===== POLICY: QUEUE-BASED =====
const PolicyQueueBased = {
  name: 'Estado de Colas + Hora',
  description: 'Desvía vuelos basándose en la longitud de las colas, hora del día y combustible',
  
  shouldDivert(flight, simState) {
    const { currentTime, mainQueueLength, contQueueLength, contingencyOpen, mainRunwayFactor, hurricanes } = simState;
    
    // Check for active hurricane
    let hurricaneActive = false;
    for (const h of hurricanes) {
      if (h.getStatus(currentTime) === 'active') hurricaneActive = true;
    }
    
    // If hurricane active and no runways, must divert if possible
    if (hurricaneActive && mainRunwayFactor === 0 && contingencyOpen) {
      return { divert: true, reason: 'Sin pistas disponibles - desvío forzado' };
    }
    
    // Queue-based: divert if main queue > threshold and contingency has capacity
    const queueThreshold = 5;
    if (mainQueueLength > queueThreshold && contQueueLength < 3 && contingencyOpen) {
      return { divert: true, reason: `Cola principal saturada (${mainQueueLength} vuelos)` };
    }
    
    // Fuel-based: divert if fuel getting low and contingency closer/available
    if (flight.fuelRemaining < 30 && contingencyOpen && contQueueLength < mainQueueLength) {
      return { divert: true, reason: 'Combustible bajo - desvío a cola más corta' };
    }
    
    // Time-based: prefer main airport during contingency night hours
    const simHour = (Math.floor(currentTime / 60)) % 24;
    if (simHour >= 16 && simHour < 18 && mainQueueLength > 3 && contingencyOpen) {
      // Before contingency closes, proactively divert some traffic
      return { divert: true, reason: 'Redistribución proactiva antes del cierre nocturno' };
    }
    
    return { divert: false };
  },
  
  shouldCancel(flight, simState) {
    const { contingencyOpen, mainRunwayFactor  } = simState;
    
    if (mainRunwayFactor === 0 && !contingencyOpen) {
      return { cancel: true, reason: 'Sin aeropuertos operativos' };
    }
    
    if (flight.holdingTime > 60) {
      return { cancel: true, reason: 'Holding excesivo (>60 min)' };
    }
    
    if (flight.fuelRemaining < 8) {
      return { cancel: true, reason: 'Emergencia de combustible' };
    }
    
    return { cancel: false };
  }
};

// ===== MAIN SIMULATION CLASS =====
class AirportSimulation {
  constructor(config = {}) {
    this.config = {
      simulationDuration: config.simulationDuration || 1440, // minutes (24h default)
      flightArrivalRate: config.flightArrivalRate || 4, // flights per hour
      flightDepartureRate: config.flightDepartureRate || 4, // flights per hour
      hurricaneProbability: config.hurricaneProbability || 0.15, // per hour
      hurricaneMinDuration: config.hurricaneMinDuration || 60, // minutes
      hurricaneMaxDuration: config.hurricaneMaxDuration || 240, // minutes
      hurricaneMinIntensity: config.hurricaneMinIntensity || 1,
      hurricaneMaxIntensity: config.hurricaneMaxIntensity || 5,
      recoveryTimeMin: config.recoveryTimeMin || 30,
      recoveryTimeMax: config.recoveryTimeMax || 90,
      contingencyOpenHour: config.contingencyOpenHour || 6,
      contingencyCloseHour: config.contingencyCloseHour || 18,
      divertFlightTime: config.divertFlightTime || 12, // minutes
      maxHoldingTime: config.maxHoldingTime || 60,
      landingProcessTime: config.landingProcessTime || 3, // minutes
      takeoffProcessTime: config.takeoffProcessTime || 3,
      seed: config.seed || Math.floor(Math.random() * 100000),
      policy: config.policy || 'weather', // 'weather' | 'queue'
      ...config
    };

    this.reset();
  }

  reset() {
    this.rng = new Random(this.config.seed);
    this.currentTime = 0;
    this.running = false;
    this.paused = false;
    this.eventQueue = new EventQueue();
    this.stats = new SimStats();
    
    Flight.reset();
    
    // Airports
    this.mainRunways = [
      new Runway('Pista 1L', 'main'),
      new Runway('Pista 2R', 'main')
    ];
    this.contingencyRunways = [
      new Runway('Pista 1', 'contingency')
    ];
    
    // Queues
    this.mainArrivalQueue = [];
    this.mainDepartureQueue = [];
    this.contingencyArrivalQueue = [];
    this.contingencyDepartureQueue = [];
    
    // All flights
    this.flights = [];
    this.activeFlights = [];
    
    // Hurricanes
    this.hurricanes = [];
    
    // Event log
    this.eventLog = [];
    
    // State
    this.mainRunwayFactor = 1;
    this.contingencyOpen = false;
    
    // Callbacks
    this.onUpdate = null;
    this.onEvent = null;
    this.onComplete = null;

    this.policy = this.config.policy === 'queue' ? PolicyQueueBased : PolicyWeatherBased;
  }

  // ===== INITIALIZATION =====
  initialize() {
    this.reset();
    this.generateHurricanes();
    this.scheduleFlightArrivals();
    this.scheduleFlightDepartures();
    
    // Schedule periodic state updates
    this.eventQueue.schedule({
      time: 0,
      type: 'state_update'
    });
    
    this.logEvent('system', 0, `🚀 Simulación iniciada - Política: ${this.policy.name}`);
    this.logEvent('system', 0, `📊 ${this.flights.length} vuelos programados en ${this.config.simulationDuration / 60}h`);
    this.logEvent('system', 0, `🌀 ${this.hurricanes.length} eventos de huracán programados`);
  }

  // ===== HURRICANE GENERATION =====
  generateHurricanes() {
    const names = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta'];
    let id = 0;
    
    // Check each hour for potential hurricane
    for (let hour = 0; hour < this.config.simulationDuration / 60; hour++) {
      if (this.rng.next() < this.config.hurricaneProbability) {
        // Check no overlap with existing hurricanes
        const startMin = hour * 60 + this.rng.uniform(0, 60);
        const duration = this.rng.uniform(
          this.config.hurricaneMinDuration,
          this.config.hurricaneMaxDuration
        );
        const intensity = Math.round(this.rng.uniform(
          this.config.hurricaneMinIntensity,
          this.config.hurricaneMaxIntensity
        ));
        const recoveryTime = this.rng.uniform(
          this.config.recoveryTimeMin,
          this.config.recoveryTimeMax
        );
        
        // Check no overlap
        const overlaps = this.hurricanes.some(h => {
          return !(startMin + duration + recoveryTime < h.startTime || startMin > h.recoveryEndTime);
        });
        
        if (!overlaps && startMin + duration < this.config.simulationDuration) {
          const hurricane = new Hurricane({
            id: ++id,
            name: names[id % names.length],
            startTime: startMin,
            duration: Math.round(duration),
            intensity,
            recoveryTime: Math.round(recoveryTime)
          });
          this.hurricanes.push(hurricane);
          
          // Schedule hurricane events
          this.eventQueue.schedule({
            time: hurricane.startTime,
            type: 'hurricane_start',
            data: hurricane
          });
          this.eventQueue.schedule({
            time: hurricane.endTime,
            type: 'hurricane_end',
            data: hurricane
          });
          this.eventQueue.schedule({
            time: hurricane.recoveryEndTime,
            type: 'hurricane_recovery_end',
            data: hurricane
          });
          
          this.stats.hurricaneEvents++;
          this.stats.totalHurricaneDuration += Math.round(duration);
        }
      }
    }
  }

  // ===== FLIGHT GENERATION =====
  scheduleFlightArrivals() {
    const airlines = ['AER', 'IBE', 'COP', 'AVI', 'VOI', 'LAN', 'AAL', 'UAL', 'DAL'];
    const origins = ['MEX', 'BOG', 'MIA', 'MAD', 'LIM', 'SCL', 'GRU', 'EZE', 'PTY'];
    
    let time = this.rng.exponential(this.config.flightArrivalRate / 60);
    
    while (time < this.config.simulationDuration) {
      const airline = airlines[Math.floor(this.rng.next() * airlines.length)];
      const origin = origins[Math.floor(this.rng.next() * origins.length)];
      const flightNum = Math.floor(this.rng.uniform(100, 9999));
      
      const flight = new Flight({
        callsign: `${airline}${flightNum}`,
        type: 'arrival',
        scheduledTime: Math.round(time),
        airline,
        origin,
        destination: 'APR', // Aeropuerto Principal
        fuelRemaining: this.rng.uniform(40, 100),
        fuelBurnRate: this.rng.uniform(0.3, 0.8),
        processingTime: Math.round(this.rng.triangular(2, 3, 5))
      });
      
      this.flights.push(flight);
      this.stats.totalFlights++;
      this.stats.arrivals++;
      
      this.eventQueue.schedule({
        time: Math.round(time),
        type: 'flight_arrival',
        data: flight
      });
      
      time += this.rng.exponential(this.config.flightArrivalRate / 60);
    }
  }

  scheduleFlightDepartures() {
    const airlines = ['AER', 'IBE', 'COP', 'AVI', 'VOI', 'LAN', 'AAL', 'UAL', 'DAL'];
    const destinations = ['MEX', 'BOG', 'MIA', 'MAD', 'LIM', 'SCL', 'GRU', 'EZE', 'PTY'];
    
    let time = this.rng.exponential(this.config.flightDepartureRate / 60);
    
    while (time < this.config.simulationDuration) {
      const airline = airlines[Math.floor(this.rng.next() * airlines.length)];
      const dest = destinations[Math.floor(this.rng.next() * destinations.length)];
      const flightNum = Math.floor(this.rng.uniform(100, 9999));
      
      const flight = new Flight({
        callsign: `${airline}${flightNum}`,
        type: 'departure',
        scheduledTime: Math.round(time),
        airline,
        origin: 'APR',
        destination: dest,
        fuelRemaining: 100,
        fuelBurnRate: 0,
        processingTime: Math.round(this.rng.triangular(2, 3, 5))
      });
      
      this.flights.push(flight);
      this.stats.totalFlights++;
      this.stats.departures++;
      
      this.eventQueue.schedule({
        time: Math.round(time),
        type: 'flight_departure',
        data: flight
      });
      
      time += this.rng.exponential(this.config.flightDepartureRate / 60);
    }
  }

  // ===== IS CONTINGENCY OPEN? =====
  isContingencyOpen(time) {
    const hour = (Math.floor(time / 60)) % 24;
    return hour >= this.config.contingencyOpenHour && hour < this.config.contingencyCloseHour;
  }

  // ===== GET CURRENT RUNWAY FACTOR =====
  getCurrentRunwayFactor(time) {
    let factor = 1;
    for (const h of this.hurricanes) {
      const f = h.getRunwayFactor(time);
      factor = Math.min(factor, f);
    }
    return factor;
  }

  // ===== PROCESS EVENT =====
  processEvent(event) {
    this.currentTime = event.time;
    
    switch (event.type) {
      case 'flight_arrival':
        this.handleFlightArrival(event.data);
        break;
      case 'flight_departure':
        this.handleFlightDeparture(event.data);
        break;
      case 'runway_free':
        this.handleRunwayFree(event.data.runway, event.data.flight);
        break;
      case 'hurricane_start':
        this.handleHurricaneStart(event.data);
        break;
      case 'hurricane_end':
        this.handleHurricaneEnd(event.data);
        break;
      case 'hurricane_recovery_end':
        this.handleHurricaneRecoveryEnd(event.data);
        break;
      case 'holding_update':
        this.handleHoldingUpdate();
        break;
      case 'divert_arrival':
        this.handleDivertArrival(event.data);
        break;
      case 'state_update':
        this.recordStateSample();
        // Schedule next update
        if (this.currentTime + 5 < this.config.simulationDuration) {
          this.eventQueue.schedule({
            time: this.currentTime + 5,
            type: 'state_update'
          });
        }
        break;
    }
  }

  // ===== EVENT HANDLERS =====
  handleFlightArrival(flight) {
    flight.status = 'approaching';
    this.activeFlights.push(flight);
    
    // Get simulation state for policy decision
    const simState = this.getSimState();
    
    // Check cancel first
    const cancelDecision = this.policy.shouldCancel(flight, simState);
    if (cancelDecision.cancel) {
      this.cancelFlight(flight, cancelDecision.reason);
      return;
    }
    
    // Check divert
    const divertDecision = this.policy.shouldDivert(flight, simState);
    if (divertDecision.divert) {
      this.divertFlight(flight, divertDecision.reason);
      return;
    }
    
    // Try to assign to main airport runway
    const runway = this.findAvailableRunway('main');
    if (runway) {
      this.assignToRunway(flight, runway);
    } else {
      // Add to queue (holding pattern)
      flight.status = 'holding';
      this.mainArrivalQueue.push(flight);
      this.logEvent('system', this.currentTime, 
        `✈️ ${flight.callsign} en espera - Cola principal: ${this.mainArrivalQueue.length}`);
      
      // Schedule holding updates
      this.scheduleHoldingUpdate();
    }
  }

  handleFlightDeparture(flight) {
    flight.status = 'waiting_departure';
    this.activeFlights.push(flight);
    
    const simState = this.getSimState();
    
    // Check cancel
    const cancelDecision = this.policy.shouldCancel(flight, simState);
    if (cancelDecision.cancel) {
      this.cancelFlight(flight, cancelDecision.reason);
      return;
    }
    
    // Departures can also be diverted to contingency
    const divertDecision = this.policy.shouldDivert(flight, simState);
    if (divertDecision.divert && flight.type === 'departure') {
      this.divertFlight(flight, divertDecision.reason);
      return;
    }
    
    // Try runway
    const runway = this.findAvailableRunway('main');
    if (runway) {
      this.assignToRunway(flight, runway);
    } else {
      flight.status = 'waiting_departure';
      this.mainDepartureQueue.push(flight);
    }
  }

  handleRunwayFree(runway, flight) {
    runway.release();
    
    // Complete the flight
    if (flight.type === 'arrival') {
      flight.status = 'landed';
      flight.completionTime = this.currentTime;
      flight.actualTime = this.currentTime;
      const waitTime = flight.completionTime - flight.scheduledTime;
      flight.waitTime = Math.max(0, waitTime);
      this.stats.completed++;
      this.stats.totalWaitTime += flight.waitTime;
      this.stats.maxWaitTime = Math.max(this.stats.maxWaitTime, flight.waitTime);
      
      if (runway.airport === 'main') this.stats.mainAirportOps++;
      else this.stats.contingencyAirportOps++;
      
      const hour = Math.floor(this.currentTime / 60);
      this.stats.addHourlyStat(hour, 'completed', 1);
      this.stats.addHourlyStat(hour, 'waitTime', flight.waitTime);
      this.stats.addHourlyStat(hour, 'flights', 1);
      
      this.logEvent('landing', this.currentTime, 
        `🛬 ${flight.callsign} aterrizó en ${runway.airport === 'main' ? 'Principal' : 'Contingencia'} (${runway.name}) - Espera: ${flight.waitTime}min`);
    } else {
      flight.status = 'departed';
      flight.completionTime = this.currentTime;
      flight.actualTime = this.currentTime;
      const waitTime = flight.completionTime - flight.scheduledTime;
      flight.waitTime = Math.max(0, waitTime);
      this.stats.completed++;
      this.stats.totalWaitTime += flight.waitTime;
      
      if (runway.airport === 'main') this.stats.mainAirportOps++;
      else this.stats.contingencyAirportOps++;
      
      const hour = Math.floor(this.currentTime / 60);
      this.stats.addHourlyStat(hour, 'completed', 1);
      
      this.logEvent('takeoff', this.currentTime, 
        `🛫 ${flight.callsign} despegó de ${runway.airport === 'main' ? 'Principal' : 'Contingencia'} (${runway.name})`);
    }
    
    // Remove from active
    this.activeFlights = this.activeFlights.filter(f => f.id !== flight.id);
    
    // Process queues
    this.processQueues(runway.airport);
  }

  handleHurricaneStart(hurricane) {
    hurricane.active = true;
    this.mainRunwayFactor = this.getCurrentRunwayFactor(this.currentTime);
    
    // Close runways based on intensity
    if (this.mainRunwayFactor === 0) {
      this.mainRunways.forEach(r => r.operational = false);
    } else if (this.mainRunwayFactor === 0.5) {
      this.mainRunways[1].operational = false; // Close second runway
    }
    
    this.logEvent('weather', this.currentTime, 
      `🌀 ¡HURACÁN ${hurricane.name} (Cat ${hurricane.intensity}) ha llegado! Duración estimada: ${hurricane.duration}min`);
    
    if (this.onEvent) {
      this.onEvent({
        type: 'hurricane_start',
        hurricane,
        time: this.currentTime
      });
    }
    
    // Re-evaluate all holding flights
    this.reEvaluateHoldingFlights();
  }

  handleHurricaneEnd(hurricane) {
    hurricane.active = false;
    hurricane.recovering = true;
    this.mainRunwayFactor = this.getCurrentRunwayFactor(this.currentTime);
    
    // Start recovery - open at least one runway
    this.mainRunways[0].operational = true;
    
    this.logEvent('weather', this.currentTime, 
      `🌤️ Huracán ${hurricane.name} ha pasado. Iniciando recuperación (${hurricane.recoveryTime}min)`);
    
    if (this.onEvent) {
      this.onEvent({
        type: 'hurricane_end',
        hurricane,
        time: this.currentTime
      });
    }
    
    this.processQueues('main');
  }

  handleHurricaneRecoveryEnd(hurricane) {
    hurricane.recovering = false;
    this.mainRunwayFactor = this.getCurrentRunwayFactor(this.currentTime);
    
    // Restore all runways
    this.mainRunways.forEach(r => r.operational = true);
    
    this.logEvent('weather', this.currentTime, 
      `✅ Recuperación completa tras Huracán ${hurricane.name}. Todas las pistas operativas.`);
    
    if (this.onEvent) {
      this.onEvent({
        type: 'recovery_end',
        hurricane,
        time: this.currentTime
      });
    }
    
    this.processQueues('main');
  }

  handleHoldingUpdate() {
    // Update fuel and holding time for all holding flights
    const holdingFlights = [
      ...this.mainArrivalQueue,
      ...this.contingencyArrivalQueue
    ].filter(f => f.status === 'holding');
    
    for (const flight of holdingFlights) {
      flight.holdingTime += 1;
      flight.fuelRemaining = Math.max(0, flight.fuelRemaining - flight.fuelBurnRate);
      this.stats.totalFuelBurned += flight.fuelBurnRate;
      this.stats.totalHoldingTime += 1;
      
      // Check for critical fuel
      if (flight.fuelRemaining < 15 && flight.fuelRemaining >= 14) {
        this.logEvent('system', this.currentTime, 
          `⛽ ${flight.callsign} - Combustible bajo: ${flight.fuelRemaining.toFixed(0)}%`);
      }
      
      // Re-evaluate
      const simState = this.getSimState();
      const cancelDecision = this.policy.shouldCancel(flight, simState);
      if (cancelDecision.cancel) {
        // Remove from queue
        this.mainArrivalQueue = this.mainArrivalQueue.filter(f => f.id !== flight.id);
        this.contingencyArrivalQueue = this.contingencyArrivalQueue.filter(f => f.id !== flight.id);
        this.cancelFlight(flight, cancelDecision.reason);
        continue;
      }
      
      const divertDecision = this.policy.shouldDivert(flight, simState);
      if (divertDecision.divert && !flight.diverted) {
        this.mainArrivalQueue = this.mainArrivalQueue.filter(f => f.id !== flight.id);
        this.divertFlight(flight, divertDecision.reason);
      }
    }
    
    // Schedule next holding update if there are still flights holding
    if (this.mainArrivalQueue.length > 0 || this.contingencyArrivalQueue.length > 0) {
      this.scheduleHoldingUpdate();
    }
  }

  handleDivertArrival(flight) {
    // Flight has arrived at contingency airport
    const runway = this.findAvailableRunway('contingency');
    if (runway && this.isContingencyOpen(this.currentTime)) {
      this.assignToRunway(flight, runway);
    } else if (this.isContingencyOpen(this.currentTime)) {
      flight.status = 'holding';
      this.contingencyArrivalQueue.push(flight);
      this.scheduleHoldingUpdate();
    } else {
      this.cancelFlight(flight, 'Aeropuerto de contingencia cerrado (noche)');
    }
  }

  // ===== HELPER METHODS =====
  getSimState() {
    return {
      currentTime: this.currentTime,
      hurricanes: this.hurricanes,
      contingencyOpen: this.isContingencyOpen(this.currentTime),
      mainRunwayFactor: this.mainRunwayFactor,
      mainQueueLength: this.mainArrivalQueue.length + this.mainDepartureQueue.length,
      contQueueLength: this.contingencyArrivalQueue.length + this.contingencyDepartureQueue.length
    };
  }

  findAvailableRunway(airport) {
    const runways = airport === 'main' ? this.mainRunways : this.contingencyRunways;
    return runways.find(r => r.isAvailable(this.currentTime));
  }

  assignToRunway(flight, runway) {
    flight.assignedRunway = runway.name;
    flight.assignedAirport = runway.airport;
    flight.status = flight.type === 'arrival' ? 'landing' : 'takeoff';
    runway.assignFlight(flight, this.currentTime);
    
    // Schedule runway free event
    this.eventQueue.schedule({
      time: this.currentTime + flight.processingTime,
      type: 'runway_free',
      data: { runway, flight }
    });
  }

  divertFlight(flight, reason) {
    flight.diverted = true;
    flight.divertTime = this.currentTime;
    flight.status = 'diverted';
    flight.assignedAirport = 'contingency';
    this.stats.diverted++;
    
    const hour = Math.floor(this.currentTime / 60);
    this.stats.addHourlyStat(hour, 'diverted', 1);
    
    this.logEvent('divert', this.currentTime, 
      `↩️ ${flight.callsign} desviado a Contingencia - ${reason}`);
    
    // Schedule arrival at contingency after flight time
    this.eventQueue.schedule({
      time: this.currentTime + this.config.divertFlightTime,
      type: 'divert_arrival',
      data: flight
    });
    
    if (this.onEvent) {
      this.onEvent({
        type: 'flight_diverted',
        flight,
        reason,
        time: this.currentTime
      });
    }
  }

  cancelFlight(flight, reason) {
    flight.cancelled = true;
    flight.cancelTime = this.currentTime;
    flight.status = 'cancelled';
    this.stats.cancelled++;
    
    const hour = Math.floor(this.currentTime / 60);
    this.stats.addHourlyStat(hour, 'cancelled', 1);
    
    this.logEvent('cancel', this.currentTime, 
      `❌ ${flight.callsign} cancelado - ${reason}`);
    
    // Remove from active
    this.activeFlights = this.activeFlights.filter(f => f.id !== flight.id);
    
    if (this.onEvent) {
      this.onEvent({
        type: 'flight_cancelled',
        flight,
        reason,
        time: this.currentTime
      });
    }
  }

  processQueues(airport) {
    if (airport === 'main' || airport === 'both') {
      // Process main arrival queue
      while (this.mainArrivalQueue.length > 0) {
        const runway = this.findAvailableRunway('main');
        if (!runway) break;
        const flight = this.mainArrivalQueue.shift();
        this.assignToRunway(flight, runway);
      }
      // Process main departure queue
      while (this.mainDepartureQueue.length > 0) {
        const runway = this.findAvailableRunway('main');
        if (!runway) break;
        const flight = this.mainDepartureQueue.shift();
        this.assignToRunway(flight, runway);
      }
    }
    
    if (airport === 'contingency' || airport === 'both') {
      if (this.isContingencyOpen(this.currentTime)) {
        while (this.contingencyArrivalQueue.length > 0) {
          const runway = this.findAvailableRunway('contingency');
          if (!runway) break;
          const flight = this.contingencyArrivalQueue.shift();
          this.assignToRunway(flight, runway);
        }
        while (this.contingencyDepartureQueue.length > 0) {
          const runway = this.findAvailableRunway('contingency');
          if (!runway) break;
          const flight = this.contingencyDepartureQueue.shift();
          this.assignToRunway(flight, runway);
        }
      }
    }
  }

  reEvaluateHoldingFlights() {
    const simState = this.getSimState();
    const toRemove = [];
    
    for (const flight of this.mainArrivalQueue) {
      const divertDecision = this.policy.shouldDivert(flight, simState);
      if (divertDecision.divert) {
        toRemove.push(flight.id);
        this.divertFlight(flight, divertDecision.reason);
      }
      
      const cancelDecision = this.policy.shouldCancel(flight, simState);
      if (cancelDecision.cancel) {
        toRemove.push(flight.id);
        this.cancelFlight(flight, cancelDecision.reason);
      }
    }
    
    this.mainArrivalQueue = this.mainArrivalQueue.filter(f => !toRemove.includes(f.id));
  }

  scheduleHoldingUpdate() {
    // Only schedule if not already scheduled
    const hasHoldingUpdate = this.eventQueue.events.some(
      e => e.type === 'holding_update' && e.time > this.currentTime && e.time <= this.currentTime + 2
    );
    if (!hasHoldingUpdate) {
      this.eventQueue.schedule({
        time: this.currentTime + 1,
        type: 'holding_update'
      });
    }
  }

  recordStateSample() {
    const t = this.currentTime;
    
    this.stats.queueLengthHistory.push({
      time: t,
      mainQueue: this.mainArrivalQueue.length + this.mainDepartureQueue.length,
      contQueue: this.contingencyArrivalQueue.length + this.contingencyDepartureQueue.length
    });
    
    if (this.stats.completed > 0) {
      this.stats.waitTimeHistory.push({
        time: t,
        avgWait: this.stats.getAverageWaitTime()
      });
    }
    
    this.stats.flightStatusHistory.push({
      time: t,
      completed: this.stats.completed,
      cancelled: this.stats.cancelled,
      diverted: this.stats.diverted
    });
    
    // Runway utilization
    const calcUtil = (runways) => {
      const busy = runways.filter(r => !r.isAvailable(t) && r.operational).length;
      const total = runways.filter(r => r.operational).length;
      return total > 0 ? (busy / total) * 100 : 0;
    };
    
    this.stats.runwayUtilHistory.push({
      time: t,
      mainUtil: calcUtil(this.mainRunways),
      contUtil: calcUtil(this.contingencyRunways)
    });

    // Average fuel of holding flights
    const holdingFlights = this.mainArrivalQueue.filter(f => f.status === 'holding');
    if (holdingFlights.length > 0) {
      const avgFuel = holdingFlights.reduce((s, f) => s + f.fuelRemaining, 0) / holdingFlights.length;
      this.stats.fuelHistory.push({ time: t, avgFuel });
    }
  }

  // ===== EVENT LOG =====
  logEvent(type, time, message) {
    const entry = { type, time, message, timestamp: this.formatTime(time) };
    this.eventLog.unshift(entry);
    if (this.eventLog.length > 500) this.eventLog.pop();
    
    if (this.onEvent) {
      this.onEvent(entry);
    }
  }

  formatTime(minutes) {
    const h = Math.floor(minutes / 60) % 24;
    const m = Math.floor(minutes % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  formatDay(minutes) {
    const day = Math.floor(minutes / 1440) + 1;
    return `Día ${day}`;
  }

  // ===== RUN SIMULATION =====
  // Step-by-step for animation
  step() {
    if (this.eventQueue.isEmpty()) return false;
    
    const event = this.eventQueue.next();
    if (event.time > this.config.simulationDuration) return false;
    
    this.processEvent(event);
    
    // Update contingency status
    this.contingencyOpen = this.isContingencyOpen(this.currentTime);
    this.mainRunwayFactor = this.getCurrentRunwayFactor(this.currentTime);
    
    return true;
  }

  // Run N steps
  runSteps(n) {
    let processed = 0;
    for (let i = 0; i < n; i++) {
      if (!this.step()) break;
      processed++;
    }
    return processed;
  }

  // Run until time T
  runUntil(targetTime) {
    while (!this.eventQueue.isEmpty()) {
      const next = this.eventQueue.peek();
      if (!next || next.time > targetTime || next.time > this.config.simulationDuration) break;
      this.step();
    }
    this.currentTime = Math.min(targetTime, this.config.simulationDuration);
  }

  // Run complete simulation
  runAll() {
    while (this.step()) {}
    this.logEvent('system', this.currentTime, '🏁 Simulación completada');
    if (this.onComplete) this.onComplete(this.stats);
  }

  // ===== GETTERS =====
  getProgress() {
    return this.currentTime / this.config.simulationDuration;
  }

  getFlightBoard() {
    return this.flights.slice().sort((a, b) => a.scheduledTime - b.scheduledTime);
  }

  getActiveWeatherEvents() {
    return this.hurricanes.filter(h => {
      const s = h.getStatus(this.currentTime);
      return s === 'active' || s === 'recovering';
    });
  }

  getSummary() {
    return {
      currentTime: this.currentTime,
      formattedTime: this.formatTime(this.currentTime),
      day: this.formatDay(this.currentTime),
      progress: this.getProgress(),
      totalFlights: this.stats.totalFlights,
      completed: this.stats.completed,
      cancelled: this.stats.cancelled,
      diverted: this.stats.diverted,
      avgWaitTime: this.stats.getAverageWaitTime().toFixed(1),
      maxWaitTime: this.stats.maxWaitTime,
      cancellationRate: this.stats.getCancellationRate().toFixed(1),
      diversionRate: this.stats.getDiversionRate().toFixed(1),
      mainQueueLength: this.mainArrivalQueue.length + this.mainDepartureQueue.length,
      contQueueLength: this.contingencyArrivalQueue.length + this.contingencyDepartureQueue.length,
      mainRunwayFactor: this.mainRunwayFactor,
      contingencyOpen: this.contingencyOpen,
      hurricanes: this.hurricanes,
      mainRunways: this.mainRunways,
      contingencyRunways: this.contingencyRunways,
      policy: this.policy.name
    };
  }
}

// Export for use in other modules
window.AirportSimulation = AirportSimulation;
window.SimStats = SimStats;
window.PolicyWeatherBased = PolicyWeatherBased;
window.PolicyQueueBased = PolicyQueueBased;
window.Flight = Flight;
