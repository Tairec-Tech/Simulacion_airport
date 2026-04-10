/**
 * ============================================================
 *  MAIN APPLICATION CONTROLLER
 *  Ties together simulation, visualization, charts, and UI
 * ============================================================
 */

class App {
  constructor() {
    this.simulation = null;
    this.visualization = null;
    this.charts = null;
    this.animationFrame = null;
    this.simulationTimer = null;
    this.speed = 1;
    this.maxSpeed = 100;
    this.isRunning = false;
    this.isPaused = false;
    this.currentPolicy = 'weather';
    
    // Comparison results storage
    this.comparisonResults = {};
    
    this.init();
  }

  init() {
    // Hide preloader after load
    window.addEventListener('load', () => {
      setTimeout(() => {
        const preloader = document.getElementById('preloader');
        if (preloader) preloader.classList.add('hidden');
      }, 1500);
    });

    // Initialize charts
    this.charts = new DashboardCharts();
    this.charts.createQueueChart('chart-queue');
    this.charts.createStatusChart('chart-status');
    this.charts.createRunwayChart('chart-runway');
    this.charts.createWaitTimeChart('chart-waittime');
    this.charts.createComparisonDoughnut('chart-doughnut');
    this.charts.createHourlyChart('chart-hourly');

    // Initialize 3D visualization
    this.visualization = new AirportVisualization('viewport-3d');

    // Bind UI controls
    this.bindControls();
    this.bindTabs();
    this.bindSpeedControls();

    // Set initial values
    this.updateTimeDisplay(0);
    this.updateWeatherBadge('clear');

    // Initialize with default config
    this.initSimulation();
  }

  // ===== CONFIGURATION =====
  getConfig() {
    const getVal = (id, def) => {
      const el = document.getElementById(id);
      return el ? parseFloat(el.value) : def;
    };

    return {
      simulationDuration: getVal('cfg-duration', 1440),
      flightArrivalRate: getVal('cfg-arrival-rate', 4),
      flightDepartureRate: getVal('cfg-departure-rate', 4),
      hurricaneProbability: getVal('cfg-hurricane-prob', 0.15),
      hurricaneMinDuration: getVal('cfg-hurricane-min-dur', 60),
      hurricaneMaxDuration: getVal('cfg-hurricane-max-dur', 240),
      hurricaneMinIntensity: getVal('cfg-hurricane-min-int', 1),
      hurricaneMaxIntensity: getVal('cfg-hurricane-max-int', 5),
      recoveryTimeMin: getVal('cfg-recovery-min', 30),
      recoveryTimeMax: getVal('cfg-recovery-max', 90),
      contingencyOpenHour: getVal('cfg-cont-open', 6),
      contingencyCloseHour: getVal('cfg-cont-close', 18),
      divertFlightTime: getVal('cfg-divert-time', 12),
      maxHoldingTime: getVal('cfg-max-holding', 60),
      seed: getVal('cfg-seed', Math.floor(Math.random() * 100000)),
      policy: this.currentPolicy
    };
  }

  // ===== SIMULATION LIFECYCLE =====
  initSimulation() {
    const config = this.getConfig();
    this.simulation = new AirportSimulation(config);
    
    this.simulation.onEvent = (event) => {
      this.updateEventLog(event);
    };

    this.simulation.onComplete = (stats) => {
      this.isRunning = false;
      this.updateButtonStates();
      this.showNotification('success', '✅ Simulación completada exitosamente');
      this.updateAllUI();
      
      // Store for comparison
      this.comparisonResults[this.currentPolicy] = {
        policy: this.simulation.policy.name,
        stats: stats,
        summary: this.simulation.getSummary()
      };
      
      this.updateComparisonTable();
    };

    this.simulation.initialize();
    this.updateAllUI();
    this.updateHurricaneTimeline();
  }

  startSimulation() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.isPaused = false;
    this.updateButtonStates();
    this.showNotification('info', `▶️ Simulación iniciada - ${this.simulation.policy.name}`);
    this.runSimulationLoop();
  }

  pauseSimulation() {
    this.isPaused = !this.isPaused;
    this.updateButtonStates();
    
    if (this.isPaused) {
      if (this.simulationTimer) clearTimeout(this.simulationTimer);
      this.showNotification('warning', '⏸️ Simulación pausada');
    } else {
      this.showNotification('info', '▶️ Simulación reanudada');
      this.runSimulationLoop();
    }
  }

  stopSimulation() {
    this.isRunning = false;
    this.isPaused = false;
    if (this.simulationTimer) clearTimeout(this.simulationTimer);
    this.updateButtonStates();
    this.showNotification('warning', '⏹️ Simulación detenida');
  }

  resetSimulation() {
    this.stopSimulation();
    this.initSimulation();
    this.showNotification('info', '🔄 Simulación reiniciada');
  }

  runSimulationLoop() {
    if (!this.isRunning || this.isPaused) return;
    
    // Run multiple steps per frame based on speed
    const stepsPerFrame = Math.max(1, Math.floor(this.speed));
    let completed = false;
    
    for (let i = 0; i < stepsPerFrame; i++) {
      if (!this.simulation.step()) {
        completed = true;
        break;
      }
    }
    
    if (completed) {
      this.simulation.logEvent('system', this.simulation.currentTime, '🏁 Simulación completada');
      if (this.simulation.onComplete) this.simulation.onComplete(this.simulation.stats);
      return;
    }
    
    // Update UI periodically
    this.updateAllUI();
    
    // Update 3D
    if (this.visualization) {
      const summary = this.simulation.getSummary();
      this.visualization.updateFromSimulation({
        currentTime: this.simulation.currentTime,
        hurricanes: this.simulation.hurricanes,
        contingencyOpen: summary.contingencyOpen,
        mainRunways: this.simulation.mainRunways,
        contingencyRunways: this.simulation.contingencyRunways
      });
    }
    
    // Schedule next frame
    const delay = this.speed >= 50 ? 1 : this.speed >= 10 ? 16 : this.speed >= 5 ? 33 : 50;
    this.simulationTimer = setTimeout(() => this.runSimulationLoop(), delay);
  }

  runInstant() {
    if (this.isRunning) return;
    
    const config = this.getConfig();
    this.simulation = new AirportSimulation(config);
    this.simulation.initialize();
    
    this.showNotification('info', '⚡ Ejecutando simulación instantánea...');
    
    setTimeout(() => {
      this.simulation.runAll();
      
      this.comparisonResults[this.currentPolicy] = {
        policy: this.simulation.policy.name,
        stats: this.simulation.stats,
        summary: this.simulation.getSummary()
      };
      
      this.updateAllUI();
      this.updateHurricaneTimeline();
      this.updateComparisonTable();
      this.showNotification('success', '✅ Simulación completada instantáneamente');
      
      if (this.visualization) {
        this.visualization.updateFromSimulation({
          currentTime: this.simulation.currentTime,
          hurricanes: this.simulation.hurricanes,
          contingencyOpen: this.simulation.contingencyOpen,
          mainRunways: this.simulation.mainRunways
        });
      }
    }, 50);
  }

  runBothPolicies() {
    this.showNotification('info', '🔄 Ejecutando comparación de ambas políticas...');
    
    const config = this.getConfig();
    
    // Run weather policy
    config.policy = 'weather';
    const sim1 = new AirportSimulation(config);
    sim1.initialize();
    sim1.runAll();
    this.comparisonResults['weather'] = {
      policy: sim1.policy.name,
      stats: sim1.stats,
      summary: sim1.getSummary()
    };
    
    // Run queue policy with same seed for fair comparison
    config.policy = 'queue';
    const sim2 = new AirportSimulation(config);
    sim2.initialize();
    sim2.runAll();
    this.comparisonResults['queue'] = {
      policy: sim2.policy.name,
      stats: sim2.stats,
      summary: sim2.getSummary()
    };
    
    // Show current policy results
    this.simulation = this.currentPolicy === 'weather' ? sim1 : sim2;
    this.updateAllUI();
    this.updateHurricaneTimeline();
    this.updateComparisonTable();
    
    // Auto-switch to comparison tab
    document.querySelectorAll('.view-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.view-panel').forEach(p => p.classList.remove('active'));
    const compTab = document.querySelector('[data-tab="comparison"]');
    if (compTab) compTab.classList.add('active');
    document.getElementById('panel-comparison')?.classList.add('active');
    
    this.showNotification('success', '✅ Comparación completada - Ver tabla de resultados');
  }

  // ===== UI UPDATES =====
  updateAllUI() {
    if (!this.simulation) return;
    
    const summary = this.simulation.getSummary();
    
    // Time
    this.updateTimeDisplay(this.simulation.currentTime);
    
    // Weather
    const activeHurricanes = this.simulation.getActiveWeatherEvents();
    if (activeHurricanes.some(h => h.getStatus(this.simulation.currentTime) === 'active')) {
      this.updateWeatherBadge('storm');
    } else if (activeHurricanes.some(h => h.getStatus(this.simulation.currentTime) === 'recovering')) {
      this.updateWeatherBadge('warning');
    } else {
      this.updateWeatherBadge('clear');
    }
    
    // KPIs
    this.updateKPIs(summary);
    
    // Airport panels
    this.updateAirportPanels(summary);
    
    // Progress
    this.updateProgress(summary.progress);
    
    // Charts
    this.updateCharts();
    
    // Flight board
    this.updateFlightBoard();

    // Hurricane timeline
    this.updateTimelineNow();
    
    // Queue displays
    this.updateQueueDisplays();
  }

  updateTimeDisplay(minutes) {
    const timeEl = document.getElementById('sim-time');
    if (!timeEl) return;
    
    const day = Math.floor(minutes / 1440) + 1;
    const h = Math.floor((minutes % 1440) / 60);
    const m = Math.floor(minutes % 60);
    timeEl.textContent = `Día ${day} · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  updateWeatherBadge(status) {
    const badge = document.getElementById('weather-badge');
    if (!badge) return;
    
    badge.className = 'weather-badge ' + status;
    const icons = { clear: '☀️', storm: '🌀', warning: '⛈️' };
    const labels = { clear: 'Despejado', storm: 'Huracán Activo', warning: 'Recuperación' };
    badge.innerHTML = `<span>${icons[status]}</span> ${labels[status]}`;
  }

  updateKPIs(summary) {
    const setKPI = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };

    setKPI('kpi-total-flights', summary.totalFlights);
    setKPI('kpi-completed', summary.completed);
    setKPI('kpi-cancelled', summary.cancelled);
    setKPI('kpi-diverted', summary.diverted);
    setKPI('kpi-avg-wait', `${summary.avgWaitTime}m`);
    setKPI('kpi-cancel-rate', `${summary.cancellationRate}%`);
    setKPI('kpi-divert-rate', `${summary.diversionRate}%`);
    setKPI('kpi-max-wait', `${summary.maxWaitTime}m`);
  }

  updateAirportPanels(summary) {
    // Main airport
    const mainStatus = document.getElementById('main-airport-status');
    if (mainStatus) {
      if (summary.mainRunwayFactor === 0) {
        mainStatus.className = 'panel-status closed';
        mainStatus.textContent = 'Cerrado';
      } else if (summary.mainRunwayFactor < 1) {
        mainStatus.className = 'panel-status limited';
        mainStatus.textContent = 'Parcial';
      } else {
        mainStatus.className = 'panel-status operational';
        mainStatus.textContent = 'Operativo';
      }
    }

    // Main runway status dots
    const r1 = document.getElementById('main-r1-status');
    const r2 = document.getElementById('main-r2-status');
    if (r1) {
      r1.className = 'runway-status-dot ' + (
        summary.mainRunways[0].operational ? 
          (summary.mainRunways[0].currentFlight ? 'busy' : 'active') : 'closed'
      );
    }
    if (r2) {
      r2.className = 'runway-status-dot ' + (
        summary.mainRunways[1].operational ? 
          (summary.mainRunways[1].currentFlight ? 'busy' : 'active') : 'closed'
      );
    }

    // Main stats
    const setEl = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    
    setEl('main-queue-count', summary.mainQueueLength);
    setEl('main-ops-count', this.simulation.stats.mainAirportOps);
    
    // Contingency airport
    const contStatus = document.getElementById('cont-airport-status');
    if (contStatus) {
      const hour = Math.floor(this.simulation.currentTime / 60) % 24;
      if (!summary.contingencyOpen) {
        contStatus.className = 'panel-status night-closed';
        contStatus.textContent = 'Cerrado (Noche)';
      } else {
        contStatus.className = 'panel-status operational';
        contStatus.textContent = 'Operativo';
      }
    }

    const cr1 = document.getElementById('cont-r1-status');
    if (cr1) {
      cr1.className = 'runway-status-dot ' + (
        summary.contingencyOpen ? 
          (summary.contingencyRunways[0].currentFlight ? 'busy' : 'active') : 'closed'
      );
    }

    setEl('cont-queue-count', summary.contQueueLength);
    setEl('cont-ops-count', this.simulation.stats.contingencyAirportOps);

    // Operating hours display
    const hoursEl = document.getElementById('cont-hours');
    if (hoursEl) {
      hoursEl.textContent = `${this.simulation.config.contingencyOpenHour}:00 - ${this.simulation.config.contingencyCloseHour}:00`;
    }
  }

  updateProgress(progress) {
    const fill = document.getElementById('progress-fill');
    const label = document.getElementById('progress-percent');
    if (fill) fill.style.width = `${progress * 100}%`;
    if (label) label.textContent = `${(progress * 100).toFixed(1)}%`;
  }

  updateCharts() {
    if (!this.simulation) return;
    const stats = this.simulation.stats;
    
    this.charts.updateQueueChart(stats.queueLengthHistory);
    this.charts.updateStatusChart(stats.flightStatusHistory);
    this.charts.updateRunwayChart(stats.runwayUtilHistory);
    this.charts.updateWaitTimeChart(stats.waitTimeHistory);
    this.charts.updateComparisonDoughnut(
      stats.completed, stats.cancelled, stats.diverted
    );
    this.charts.updateHourlyChart(stats.hourlyStats);
  }

  updateEventLog(event) {
    const logContainer = document.getElementById('event-log-entries');
    if (!logContainer) return;
    
    const entry = document.createElement('div');
    entry.className = `log-entry ${event.type}`;
    entry.innerHTML = `
      <span class="log-time">${event.timestamp}</span>
      <span class="log-message">${event.message}</span>
    `;
    
    logContainer.insertBefore(entry, logContainer.firstChild);
    
    // Limit entries
    while (logContainer.children.length > 100) {
      logContainer.removeChild(logContainer.lastChild);
    }
  }

  updateFlightBoard() {
    const tbody = document.getElementById('flight-board-body');
    if (!tbody) return;
    
    const flights = this.simulation.flights.slice(-50); // Last 50 flights
    
    tbody.innerHTML = flights.map(f => {
      const statusClass = {
        'scheduled': 'on-time',
        'approaching': 'on-time',
        'holding': 'holding',
        'landing': 'on-time',
        'landed': 'landed',
        'takeoff': 'on-time',
        'departed': 'landed',
        'diverted': 'diverted',
        'cancelled': 'cancelled',
        'waiting_departure': 'delayed'
      }[f.status] || 'on-time';

      const statusLabel = {
        'scheduled': 'Programado',
        'approaching': 'Aproximación',
        'holding': 'En Espera',
        'landing': 'Aterrizando',
        'landed': 'Aterrizó',
        'takeoff': 'Despegando',
        'departed': 'Despegó',
        'diverted': 'Desviado',
        'cancelled': 'Cancelado',
        'waiting_departure': 'Esperando'
      }[f.status] || f.status;

      return `<tr>
        <td>${f.callsign}</td>
        <td>${f.type === 'arrival' ? '🛬 Llegada' : '🛫 Salida'}</td>
        <td>${f.origin}</td>
        <td>${f.destination}</td>
        <td>${this.simulation.formatTime(f.scheduledTime)}</td>
        <td><span class="flight-status ${statusClass}">${statusLabel}</span></td>
        <td>${f.waitTime > 0 ? f.waitTime + 'm' : '-'}</td>
        <td>${f.type === 'arrival' ? f.fuelRemaining.toFixed(0) + '%' : '-'}</td>
      </tr>`;
    }).join('');
  }

  updateHurricaneTimeline() {
    const track = document.getElementById('timeline-track');
    if (!track) return;
    
    // Clear existing events except the "now" indicator
    track.querySelectorAll('.timeline-event').forEach(el => el.remove());
    
    const duration = this.simulation.config.simulationDuration;
    
    for (const h of this.simulation.hurricanes) {
      // Hurricane active period
      const hurricaneEl = document.createElement('div');
      hurricaneEl.className = 'timeline-event hurricane';
      hurricaneEl.style.left = `${(h.startTime / duration) * 100}%`;
      hurricaneEl.style.width = `${(h.duration / duration) * 100}%`;
      hurricaneEl.textContent = `🌀 ${h.name} (Cat ${h.intensity})`;
      hurricaneEl.title = `${this.simulation.formatTime(h.startTime)} - ${this.simulation.formatTime(h.endTime)}`;
      track.appendChild(hurricaneEl);
      
      // Recovery period
      const recoveryEl = document.createElement('div');
      recoveryEl.className = 'timeline-event recovery';
      recoveryEl.style.left = `${(h.endTime / duration) * 100}%`;
      recoveryEl.style.width = `${(h.recoveryTime / duration) * 100}%`;
      recoveryEl.textContent = `Recuperación`;
      recoveryEl.title = `Recuperación: ${this.simulation.formatTime(h.endTime)} - ${this.simulation.formatTime(h.recoveryEndTime)}`;
      track.appendChild(recoveryEl);
    }
  }

  updateTimelineNow() {
    const nowEl = document.getElementById('timeline-now');
    if (!nowEl) return;
    
    const progress = this.simulation.getProgress();
    nowEl.style.left = `${progress * 100}%`;
  }

  updateQueueDisplays() {
    const mainQueueEl = document.getElementById('main-queue-display');
    const contQueueEl = document.getElementById('cont-queue-display');
    
    if (mainQueueEl) {
      const queue = [...this.simulation.mainArrivalQueue, ...this.simulation.mainDepartureQueue];
      mainQueueEl.innerHTML = queue.slice(0, 20).map(f => {
        const cls = f.fuelRemaining < 20 ? 'critical' : 'waiting';
        return `<div class="queue-plane ${cls}" data-info="${f.callsign} | ${f.fuelRemaining.toFixed(0)}% fuel">✈</div>`;
      }).join('');
      if (queue.length > 20) {
        mainQueueEl.innerHTML += `<span style="color:var(--text-muted);font-size:0.65rem;">+${queue.length - 20}</span>`;
      }
    }
    
    if (contQueueEl) {
      const queue = [...this.simulation.contingencyArrivalQueue, ...this.simulation.contingencyDepartureQueue];
      contQueueEl.innerHTML = queue.slice(0, 10).map(f => {
        const cls = f.fuelRemaining < 20 ? 'critical' : 'waiting';
        return `<div class="queue-plane ${cls}" data-info="${f.callsign}">✈</div>`;
      }).join('');
    }
  }

  updateComparisonTable() {
    const tbody = document.getElementById('comparison-body');
    if (!tbody) return;
    
    const weatherData = this.comparisonResults['weather'];
    const queueData = this.comparisonResults['queue'];
    
    if (!weatherData && !queueData) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:20px;">Ejecute ambas políticas para ver la comparación</td></tr>';
      return;
    }

    const metrics = [
      { label: 'Total de Vuelos', key: 'totalFlights', lower: false },
      { label: 'Vuelos Completados', key: 'completed', lower: false },
      { label: 'Vuelos Cancelados', key: 'cancelled', lower: true },
      { label: 'Vuelos Desviados', key: 'diverted', lower: true },
      { label: 'Tasa de Cancelación (%)', key: null, calc: (s) => s.getCancellationRate().toFixed(1), lower: true },
      { label: 'Tasa de Desvío (%)', key: null, calc: (s) => s.getDiversionRate().toFixed(1), lower: true },
      { label: 'Tiempo Prom. Espera (min)', key: null, calc: (s) => s.getAverageWaitTime().toFixed(1), lower: true },
      { label: 'Tiempo Máx. Espera (min)', key: 'maxWaitTime', lower: true },
      { label: 'Ops. Aeropuerto Principal', key: 'mainAirportOps', lower: false },
      { label: 'Ops. Aeropuerto Contingencia', key: 'contingencyAirportOps', lower: false }
    ];

    tbody.innerHTML = metrics.map(m => {
      const wVal = weatherData ? (m.calc ? m.calc(weatherData.stats) : weatherData.stats[m.key]) : '-';
      const qVal = queueData ? (m.calc ? m.calc(queueData.stats) : queueData.stats[m.key]) : '-';
      
      let wClass = '', qClass = '';
      if (weatherData && queueData) {
        const wNum = parseFloat(wVal);
        const qNum = parseFloat(qVal);
        if (m.lower) {
          wClass = wNum < qNum ? 'better' : (wNum > qNum ? 'worse' : '');
          qClass = qNum < wNum ? 'better' : (qNum > wNum ? 'worse' : '');
        } else {
          wClass = wNum > qNum ? 'better' : (wNum < qNum ? 'worse' : '');
          qClass = qNum > wNum ? 'better' : (qNum < wNum ? 'worse' : '');
        }
      }
      
      return `<tr>
        <td>${m.label}</td>
        <td class="${wClass}">${wVal}</td>
        <td class="${qClass}">${qVal}</td>
      </tr>`;
    }).join('');
  }

  updateButtonStates() {
    const startBtn = document.getElementById('btn-start');
    const pauseBtn = document.getElementById('btn-pause');
    const stopBtn = document.getElementById('btn-stop');
    
    if (startBtn) startBtn.disabled = this.isRunning;
    if (pauseBtn) {
      pauseBtn.disabled = !this.isRunning;
      pauseBtn.textContent = this.isPaused ? '▶' : '⏸';
    }
    if (stopBtn) stopBtn.disabled = !this.isRunning;
  }

  // ===== NOTIFICATIONS =====
  showNotification(type, message) {
    const container = document.getElementById('notification-container');
    if (!container) return;
    
    const notif = document.createElement('div');
    notif.className = `notification ${type}`;
    notif.innerHTML = `<span>${message}</span>`;
    container.appendChild(notif);
    
    setTimeout(() => {
      notif.style.opacity = '0';
      notif.style.transform = 'translateX(20px)';
      setTimeout(() => notif.remove(), 300);
    }, 4000);
  }

  // ===== UI BINDINGS =====
  bindControls() {
    // Start
    document.getElementById('btn-start')?.addEventListener('click', () => this.startSimulation());
    // Pause
    document.getElementById('btn-pause')?.addEventListener('click', () => this.pauseSimulation());
    // Stop
    document.getElementById('btn-stop')?.addEventListener('click', () => this.stopSimulation());
    // Reset
    document.getElementById('btn-reset')?.addEventListener('click', () => this.resetSimulation());
    // Instant run
    document.getElementById('btn-instant')?.addEventListener('click', () => this.runInstant());
    // Compare both
    document.getElementById('btn-compare')?.addEventListener('click', () => this.runBothPolicies());
    // New seed
    document.getElementById('btn-new-seed')?.addEventListener('click', () => {
      const seedInput = document.getElementById('cfg-seed');
      if (seedInput) seedInput.value = Math.floor(Math.random() * 100000);
    });

    // Policy selector
    document.getElementById('cfg-policy')?.addEventListener('change', (e) => {
      this.currentPolicy = e.target.value;
      this.resetSimulation();
    });

    // Range inputs with value display
    document.querySelectorAll('input[type="range"]').forEach(input => {
      const valueDisplay = document.getElementById(input.id + '-val');
      if (valueDisplay) {
        input.addEventListener('input', () => {
          valueDisplay.textContent = input.value;
        });
      }
    });

    // Duration display
    const durInput = document.getElementById('cfg-duration');
    if (durInput) {
      durInput.addEventListener('change', () => {
        const days = Math.floor(durInput.value / 1440);
        const hours = Math.floor((durInput.value % 1440) / 60);
        const display = document.getElementById('duration-display');
        if (display) display.textContent = `${days > 0 ? days + 'd ' : ''}${hours}h`;
      });
    }
  }

  bindTabs() {
    document.querySelectorAll('.view-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        
        document.querySelectorAll('.view-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.view-panel').forEach(p => p.classList.remove('active'));
        
        tab.classList.add('active');
        document.getElementById(`panel-${target}`)?.classList.add('active');
      });
    });
  }

  bindSpeedControls() {
    document.querySelectorAll('.speed-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.speed = parseFloat(btn.dataset.speed);
        const label = document.getElementById('speed-label');
        if (label) label.textContent = `${this.speed}x`;
      });
    });
  }
}

// ===== LAUNCH =====
document.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
