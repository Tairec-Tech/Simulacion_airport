/**
 * ============================================================
 *  CHARTS MODULE - Chart.js based dashboard charts
 * ============================================================
 */

class DashboardCharts {
  constructor() {
    this.charts = {};
    this.defaultOptions = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 300 },
      plugins: {
        legend: {
          labels: {
            color: '#94a3b8',
            font: { family: 'Inter', size: 11 },
            padding: 12,
            usePointStyle: true,
            pointStyleWidth: 8
          }
        },
        tooltip: {
          backgroundColor: 'rgba(17, 24, 39, 0.95)',
          titleColor: '#f1f5f9',
          bodyColor: '#94a3b8',
          borderColor: 'rgba(255,255,255,0.08)',
          borderWidth: 1,
          cornerRadius: 8,
          padding: 10,
          titleFont: { family: 'Inter', size: 12, weight: '600' },
          bodyFont: { family: 'JetBrains Mono', size: 11 },
          displayColors: true,
          boxPadding: 4
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)', drawBorder: false },
          ticks: { color: '#64748b', font: { family: 'JetBrains Mono', size: 10 } }
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.04)', drawBorder: false },
          ticks: { color: '#64748b', font: { family: 'JetBrains Mono', size: 10 } }
        }
      }
    };
  }

  mergeOptions(custom) {
    return this.deepMerge(JSON.parse(JSON.stringify(this.defaultOptions)), custom);
  }

  deepMerge(target, source) {
    for (const key in source) {
      if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
        if (!target[key]) target[key] = {};
        this.deepMerge(target[key], source[key]);
      } else {
        target[key] = source[key];
      }
    }
    return target;
  }

  // ===== QUEUE LENGTH CHART =====
  createQueueChart(canvasId) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    this.charts.queue = new Chart(ctx, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Cola Principal',
            data: [],
            borderColor: '#06b6d4',
            backgroundColor: 'rgba(6, 182, 212, 0.1)',
            fill: true,
            tension: 0.4,
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 4
          },
          {
            label: 'Cola Contingencia',
            data: [],
            borderColor: '#f59e0b',
            backgroundColor: 'rgba(245, 158, 11, 0.1)',
            fill: true,
            tension: 0.4,
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 4
          }
        ]
      },
      options: this.mergeOptions({
        plugins: {
          title: { display: false }
        },
        scales: {
          y: {
            beginAtZero: true,
            title: {
              display: true,
              text: 'Vuelos en Cola',
              color: '#64748b',
              font: { size: 10 }
            }
          },
          x: {
            title: {
              display: true,
              text: 'Tiempo',
              color: '#64748b',
              font: { size: 10 }
            }
          }
        }
      })
    });
  }

  updateQueueChart(data) {
    if (!this.charts.queue || !data) return;
    
    const labels = data.map(d => {
      const h = Math.floor(d.time / 60);
      const m = Math.floor(d.time % 60);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    });

    // Sample for performance
    const maxPoints = 100;
    const step = Math.max(1, Math.floor(data.length / maxPoints));
    
    this.charts.queue.data.labels = labels.filter((_, i) => i % step === 0);
    this.charts.queue.data.datasets[0].data = data.filter((_, i) => i % step === 0).map(d => d.mainQueue);
    this.charts.queue.data.datasets[1].data = data.filter((_, i) => i % step === 0).map(d => d.contQueue);
    this.charts.queue.update('none');
  }

  // ===== FLIGHT STATUS CHART =====
  createStatusChart(canvasId) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    this.charts.status = new Chart(ctx, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Completados',
            data: [],
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            fill: true,
            tension: 0.4,
            borderWidth: 2,
            pointRadius: 0
          },
          {
            label: 'Cancelados',
            data: [],
            borderColor: '#ef4444',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            fill: true,
            tension: 0.4,
            borderWidth: 2,
            pointRadius: 0
          },
          {
            label: 'Desviados',
            data: [],
            borderColor: '#8b5cf6',
            backgroundColor: 'rgba(139, 92, 246, 0.1)',
            fill: true,
            tension: 0.4,
            borderWidth: 2,
            pointRadius: 0
          }
        ]
      },
      options: this.mergeOptions({
        scales: {
          y: {
            beginAtZero: true,
            title: {
              display: true,
              text: 'Vuelos Acumulados',
              color: '#64748b',
              font: { size: 10 }
            }
          }
        }
      })
    });
  }

  updateStatusChart(data) {
    if (!this.charts.status || !data) return;

    const maxPoints = 100;
    const step = Math.max(1, Math.floor(data.length / maxPoints));
    const filtered = data.filter((_, i) => i % step === 0);

    this.charts.status.data.labels = filtered.map(d => {
      const h = Math.floor(d.time / 60);
      const m = Math.floor(d.time % 60);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    });
    this.charts.status.data.datasets[0].data = filtered.map(d => d.completed);
    this.charts.status.data.datasets[1].data = filtered.map(d => d.cancelled);
    this.charts.status.data.datasets[2].data = filtered.map(d => d.diverted);
    this.charts.status.update('none');
  }

  // ===== RUNWAY UTILIZATION CHART =====
  createRunwayChart(canvasId) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    this.charts.runway = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Pistas Principal (%)',
            data: [],
            backgroundColor: 'rgba(6, 182, 212, 0.6)',
            borderColor: '#06b6d4',
            borderWidth: 1,
            borderRadius: 4
          },
          {
            label: 'Pista Contingencia (%)',
            data: [],
            backgroundColor: 'rgba(245, 158, 11, 0.6)',
            borderColor: '#f59e0b',
            borderWidth: 1,
            borderRadius: 4
          }
        ]
      },
      options: this.mergeOptions({
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            title: {
              display: true,
              text: 'Utilización (%)',
              color: '#64748b',
              font: { size: 10 }
            }
          }
        }
      })
    });
  }

  updateRunwayChart(data) {
    if (!this.charts.runway || !data) return;

    const maxPoints = 50;
    const step = Math.max(1, Math.floor(data.length / maxPoints));
    const filtered = data.filter((_, i) => i % step === 0);

    this.charts.runway.data.labels = filtered.map(d => {
      const h = Math.floor(d.time / 60);
      const m = Math.floor(d.time % 60);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    });
    this.charts.runway.data.datasets[0].data = filtered.map(d => d.mainUtil);
    this.charts.runway.data.datasets[1].data = filtered.map(d => d.contUtil);
    this.charts.runway.update('none');
  }

  // ===== WAIT TIME CHART =====
  createWaitTimeChart(canvasId) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    this.charts.waitTime = new Chart(ctx, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Tiempo Promedio de Espera (min)',
            data: [],
            borderColor: '#ec4899',
            backgroundColor: 'rgba(236, 72, 153, 0.1)',
            fill: true,
            tension: 0.4,
            borderWidth: 2,
            pointRadius: 0
          }
        ]
      },
      options: this.mergeOptions({
        scales: {
          y: {
            beginAtZero: true,
            title: {
              display: true,
              text: 'Minutos',
              color: '#64748b',
              font: { size: 10 }
            }
          }
        }
      })
    });
  }

  updateWaitTimeChart(data) {
    if (!this.charts.waitTime || !data) return;

    const maxPoints = 100;
    const step = Math.max(1, Math.floor(data.length / maxPoints));
    const filtered = data.filter((_, i) => i % step === 0);

    this.charts.waitTime.data.labels = filtered.map(d => {
      const h = Math.floor(d.time / 60);
      const m = Math.floor(d.time % 60);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    });
    this.charts.waitTime.data.datasets[0].data = filtered.map(d => d.avgWait.toFixed(1));
    this.charts.waitTime.update('none');
  }

  // ===== COMPARISON PIE/DOUGHNUT =====
  createComparisonDoughnut(canvasId) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    this.charts.comparison = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['Completados', 'Cancelados', 'Desviados'],
        datasets: [{
          data: [0, 0, 0],
          backgroundColor: [
            'rgba(16, 185, 129, 0.8)',
            'rgba(239, 68, 68, 0.8)',
            'rgba(139, 92, 246, 0.8)'
          ],
          borderColor: [
            '#10b981',
            '#ef4444',
            '#8b5cf6'
          ],
          borderWidth: 2,
          hoverOffset: 8
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '65%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: '#94a3b8',
              font: { family: 'Inter', size: 11 },
              padding: 16,
              usePointStyle: true
            }
          },
          tooltip: {
            backgroundColor: 'rgba(17, 24, 39, 0.95)',
            titleColor: '#f1f5f9',
            bodyColor: '#94a3b8',
            borderColor: 'rgba(255,255,255,0.08)',
            borderWidth: 1,
            cornerRadius: 8,
            padding: 10
          }
        }
      }
    });
  }

  updateComparisonDoughnut(completed, cancelled, diverted) {
    if (!this.charts.comparison) return;
    this.charts.comparison.data.datasets[0].data = [completed, cancelled, diverted];
    this.charts.comparison.update('none');
  }

  // ===== HOURLY THROUGHPUT CHART =====
  createHourlyChart(canvasId) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    this.charts.hourly = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Completados',
            data: [],
            backgroundColor: 'rgba(16, 185, 129, 0.6)',
            borderColor: '#10b981',
            borderWidth: 1,
            borderRadius: 4
          },
          {
            label: 'Cancelados',
            data: [],
            backgroundColor: 'rgba(239, 68, 68, 0.6)',
            borderColor: '#ef4444',
            borderWidth: 1,
            borderRadius: 4
          },
          {
            label: 'Desviados',
            data: [],
            backgroundColor: 'rgba(139, 92, 246, 0.6)',
            borderColor: '#8b5cf6',
            borderWidth: 1,
            borderRadius: 4
          }
        ]
      },
      options: this.mergeOptions({
        scales: {
          x: {
            stacked: true,
            title: {
              display: true,
              text: 'Hora del día',
              color: '#64748b',
              font: { size: 10 }
            }
          },
          y: {
            stacked: true,
            beginAtZero: true,
            title: {
              display: true,
              text: 'Vuelos',
              color: '#64748b',
              font: { size: 10 }
            }
          }
        }
      })
    });
  }

  updateHourlyChart(hourlyStats) {
    if (!this.charts.hourly || !hourlyStats) return;

    const hours = Object.keys(hourlyStats).sort((a, b) => parseInt(a) - parseInt(b));
    
    this.charts.hourly.data.labels = hours.map(h => `${String(parseInt(h) % 24).padStart(2, '0')}:00`);
    this.charts.hourly.data.datasets[0].data = hours.map(h => hourlyStats[h].completed || 0);
    this.charts.hourly.data.datasets[1].data = hours.map(h => hourlyStats[h].cancelled || 0);
    this.charts.hourly.data.datasets[2].data = hours.map(h => hourlyStats[h].diverted || 0);
    this.charts.hourly.update('none');
  }

  // ===== DESTROY ALL =====
  destroyAll() {
    Object.values(this.charts).forEach(chart => {
      if (chart) chart.destroy();
    });
    this.charts = {};
  }
}

window.DashboardCharts = DashboardCharts;
