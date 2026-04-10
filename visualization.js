/**
 * ============================================================
 *  3D VISUALIZATION ENGINE - Three.js Airport Scene
 * ============================================================
 */

class AirportVisualization {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    if (!this.container) return;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.clock = new THREE.Clock();
    this.animationId = null;

    // Airport objects
    this.mainAirportGroup = null;
    this.contingencyAirportGroup = null;
    this.planes = [];
    this.holdingPlanes = [];
    this.particles = [];
    this.stormSystem = null;
    this.stormActive = false;
    this.raindrops = [];
    this.lightningPlane = null;

    // Labels
    this.labels = [];

    // State
    this.mainRunwaysStatus = [true, true];
    this.contingencyRunwayStatus = true;
    this.contingencyOpen = true;

    this.init();
  }

  init() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;

    // Scene
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x050810, 0.003);

    // Camera
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 2000);
    this.camera.position.set(0, 120, 200);
    this.camera.lookAt(0, 0, 30);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ 
      antialias: true, 
      alpha: true,
      powerPreference: "high-performance"
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x050810, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // Lights
    this.setupLights();

    // Ground
    this.createGround();

    // Airports
    this.createMainAirport();
    this.createContingencyAirport();

    // Connection path
    this.createConnectionPath();

    // Stars
    this.createStarfield();

    // Storm system
    this.createStormSystem();

    // Resize handler
    window.addEventListener('resize', () => this.onResize());

    // Simple orbit & zoom
    this.mouseX = 0;
    this.mouseY = 0;
    this.zoomLevel = 200;
    this.targetZoomLevel = 200;

    this.container.addEventListener('mousemove', (e) => {
      const rect = this.container.getBoundingClientRect();
      this.mouseX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      this.mouseY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    });

    // Zoom handler
    this.container.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.targetZoomLevel += e.deltaY * 0.2;
      // Clamp zoom (closer=50, farther=400)
      this.targetZoomLevel = Math.max(50, Math.min(this.targetZoomLevel, 400));
    }, { passive: false });

    // Start animation
    this.animate();
  }

  setupLights() {
    // Ambient
    const ambient = new THREE.AmbientLight(0x1a1a3e, 0.6);
    this.scene.add(ambient);

    // Main directional
    const dirLight = new THREE.DirectionalLight(0x4488ff, 0.5);
    dirLight.position.set(50, 100, 50);
    dirLight.castShadow = true;
    this.scene.add(dirLight);

    // Point lights for airports
    const mainLight = new THREE.PointLight(0x06b6d4, 1, 200);
    mainLight.position.set(-60, 20, 0);
    this.scene.add(mainLight);
    this.mainLight = mainLight;

    const contLight = new THREE.PointLight(0xf59e0b, 0.6, 150);
    contLight.position.set(80, 15, 0);
    this.scene.add(contLight);
    this.contLight = contLight;

    // Lightning light (initially off)
    this.lightningLight = new THREE.PointLight(0xffffff, 0, 500);
    this.lightningLight.position.set(-60, 80, 0);
    this.scene.add(this.lightningLight);
  }

  createGround() {
    // Ocean/ground plane
    const groundGeo = new THREE.PlaneGeometry(800, 400, 50, 50);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x0a1628,
      roughness: 0.9,
      metalness: 0.1,
      wireframe: false
    });

    // Add some wave displacement
    const positions = groundGeo.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const y = positions.getY(i);
      positions.setZ(i, Math.sin(x * 0.05) * Math.cos(y * 0.05) * 2);
    }
    groundGeo.computeVertexNormals();

    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.ground = ground;

    // Grid overlay
    const gridHelper = new THREE.GridHelper(800, 80, 0x1a2744, 0x111827);
    gridHelper.position.y = -1.5;
    this.scene.add(gridHelper);
  }

  createMainAirport() {
    this.mainAirportGroup = new THREE.Group();
    this.mainAirportGroup.position.set(-60, 0, 0);

    // Terminal building
    const terminalGeo = new THREE.BoxGeometry(30, 8, 20);
    const terminalMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.6,
      emissive: 0x0a1628,
      emissiveIntensity: 0.3
    });
    const terminal = new THREE.Mesh(terminalGeo, terminalMat);
    terminal.position.set(0, 4, 0);
    terminal.castShadow = true;
    this.mainAirportGroup.add(terminal);

    // Terminal roof
    const roofGeo = new THREE.BoxGeometry(32, 1, 22);
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.3,
      metalness: 0.7
    });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 8.5, 0);
    this.mainAirportGroup.add(roof);

    // Control tower
    const towerGeo = new THREE.CylinderGeometry(2, 2.5, 15, 8);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.3,
      metalness: 0.5
    });
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(8, 7.5, -8);
    tower.castShadow = true;
    this.mainAirportGroup.add(tower);

    // Tower cabin
    const cabinGeo = new THREE.CylinderGeometry(3.5, 2, 4, 8);
    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      roughness: 0.1,
      metalness: 0.8,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.4
    });
    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.set(8, 17, -8);
    this.mainAirportGroup.add(cabin);

    // Runway 1
    this.mainRunway1 = this.createRunway(0, 0, 25, 40);
    this.mainAirportGroup.add(this.mainRunway1);

    // Runway 2
    this.mainRunway2 = this.createRunway(0, 0, -25, 40);
    this.mainAirportGroup.add(this.mainRunway2);

    // Runway lights
    this.createRunwayLights(this.mainAirportGroup, 25, 40);
    this.createRunwayLights(this.mainAirportGroup, -25, 40);

    // Terminal windows (emissive)
    for (let i = -12; i <= 12; i += 3) {
      for (let j = 1; j < 7; j += 2.5) {
        const winGeo = new THREE.PlaneGeometry(1.5, 1.5);
        const winMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.6 + Math.random() * 0.3
        });
        const win = new THREE.Mesh(winGeo, winMat);
        win.position.set(i, j + 1, 10.1);
        this.mainAirportGroup.add(win);
      }
    }

    this.scene.add(this.mainAirportGroup);
  }

  createContingencyAirport() {
    this.contingencyAirportGroup = new THREE.Group();
    this.contingencyAirportGroup.position.set(80, 0, 0);

    // Small terminal
    const termGeo = new THREE.BoxGeometry(15, 5, 10);
    const termMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.5,
      metalness: 0.4,
      emissive: 0x0a1628,
      emissiveIntensity: 0.2
    });
    const terminal = new THREE.Mesh(termGeo, termMat);
    terminal.position.set(0, 2.5, 0);
    terminal.castShadow = true;
    this.contingencyAirportGroup.add(terminal);

    // Small tower
    const towerGeo = new THREE.CylinderGeometry(1.5, 2, 10, 6);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.3,
      metalness: 0.5
    });
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(5, 5, -5);
    this.contingencyAirportGroup.add(tower);

    const cabinGeo = new THREE.CylinderGeometry(2.5, 1.5, 3, 6);
    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.2,
      metalness: 0.7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.3
    });
    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.set(5, 11.5, -5);
    this.contingencyAirportGroup.add(cabin);

    // Single runway
    this.contRunway1 = this.createRunway(0, 0, 15, 30);
    this.contingencyAirportGroup.add(this.contRunway1);

    // Runway lights (fewer)
    this.createRunwayLights(this.contingencyAirportGroup, 15, 30, true);

    // Windows
    for (let i = -5; i <= 5; i += 3) {
      const winGeo = new THREE.PlaneGeometry(1.2, 1.2);
      const winMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.5
      });
      const win = new THREE.Mesh(winGeo, winMat);
      win.position.set(i, 3, 5.1);
      this.contingencyAirportGroup.add(win);
    }

    this.scene.add(this.contingencyAirportGroup);
  }

  createRunway(x, y, z, length) {
    const group = new THREE.Group();
    
    // Runway surface
    const runwayGeo = new THREE.PlaneGeometry(5, length);
    const runwayMat = new THREE.MeshStandardMaterial({
      color: 0x374151,
      roughness: 0.8,
      metalness: 0.1
    });
    const runway = new THREE.Mesh(runwayGeo, runwayMat);
    runway.rotation.x = -Math.PI / 2;
    runway.position.set(x, 0.1, z);
    group.add(runway);

    // Center line markings
    for (let i = -length / 2 + 2; i < length / 2; i += 4) {
      const markGeo = new THREE.PlaneGeometry(0.3, 2);
      const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
      const mark = new THREE.Mesh(markGeo, markMat);
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(x, 0.15, z + i);
      group.add(mark);
    }

    // Threshold markings
    for (let side = -1; side <= 1; side += 2) {
      for (let j = -1.5; j <= 1.5; j += 0.6) {
        const threshGeo = new THREE.PlaneGeometry(0.3, 3);
        const threshMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 });
        const thresh = new THREE.Mesh(threshGeo, threshMat);
        thresh.rotation.x = -Math.PI / 2;
        thresh.position.set(x + j, 0.15, z + side * (length / 2 - 2));
        group.add(thresh);
      }
    }

    return group;
  }

  createRunwayLights(parent, zOffset, length, sparse = false) {
    const spacing = sparse ? 6 : 3;
    const colors = [0x00ff88, 0x00ff88, 0xffffff, 0xffffff, 0xff4444];
    
    for (let i = -length / 2; i <= length / 2; i += spacing) {
      for (let side = -1; side <= 1; side += 2) {
        const colorIndex = Math.abs(i) > length / 2 - 4 ? 
          (i < 0 ? 0 : 4) : 2;
        
        const lightGeo = new THREE.SphereGeometry(0.15, 4, 4);
        const lightMat = new THREE.MeshBasicMaterial({
          color: colors[colorIndex],
          transparent: true,
          opacity: 0.8
        });
        const light = new THREE.Mesh(lightGeo, lightMat);
        light.position.set(side * 3.2, 0.2, zOffset + i);
        parent.add(light);
      }
    }
  }

  createConnectionPath() {
    // Dashed line between airports
    const points = [];
    const startX = -40;
    const endX = 65;
    const steps = 30;
    
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = startX + (endX - startX) * t;
      const y = 2 + Math.sin(t * Math.PI) * 15; // Arc
      const z = 0;
      points.push(new THREE.Vector3(x, y, z));
    }
    
    const pathGeo = new THREE.BufferGeometry().setFromPoints(points);
    const pathMat = new THREE.LineDashedMaterial({
      color: 0x64748b,
      dashSize: 3,
      gapSize: 2,
      transparent: true,
      opacity: 0.4
    });
    const path = new THREE.Line(pathGeo, pathMat);
    path.computeLineDistances();
    this.scene.add(path);
    this.connectionPath = points;

    // Distance label
    const labelGeo = new THREE.PlaneGeometry(12, 3);
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.roundRect(0, 0, 256, 64, 10);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '24px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('120 km (~12 min)', 128, 40);
    
    const labelTex = new THREE.CanvasTexture(canvas);
    const labelMat = new THREE.MeshBasicMaterial({ 
      map: labelTex, 
      transparent: true, 
      side: THREE.DoubleSide 
    });
    const label = new THREE.Mesh(labelGeo, labelMat);
    label.position.set(12, 22, 0);
    label.lookAt(this.camera.position);
    this.scene.add(label);
    this.distanceLabel = label;
  }

  createStarfield() {
    const starsGeo = new THREE.BufferGeometry();
    const starPositions = [];
    const starSizes = [];
    
    for (let i = 0; i < 2000; i++) {
      starPositions.push(
        (Math.random() - 0.5) * 800,
        Math.random() * 200 + 30,
        (Math.random() - 0.5) * 400
      );
      starSizes.push(Math.random() * 2);
    }
    
    starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    starsGeo.setAttribute('size', new THREE.Float32BufferAttribute(starSizes, 1));
    
    const starsMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.5,
      transparent: true,
      opacity: 0.6,
      sizeAttenuation: true
    });
    
    this.stars = new THREE.Points(starsGeo, starsMat);
    this.scene.add(this.stars);
  }

  createStormSystem() {
    // Storm clouds
    this.stormGroup = new THREE.Group();
    this.stormGroup.visible = false;
    
    // Dark clouds
    for (let i = 0; i < 8; i++) {
      const cloudGeo = new THREE.SphereGeometry(
        10 + Math.random() * 15, 8, 8
      );
      const cloudMat = new THREE.MeshStandardMaterial({
        color: 0x1a1a2e,
        roughness: 1,
        metalness: 0,
        transparent: true,
        opacity: 0.7
      });
      const cloud = new THREE.Mesh(cloudGeo, cloudMat);
      cloud.position.set(
        -60 + (Math.random() - 0.5) * 80,
        50 + Math.random() * 30,
        (Math.random() - 0.5) * 50
      );
      cloud.scale.y = 0.4;
      this.stormGroup.add(cloud);
    }
    
    this.scene.add(this.stormGroup);

    // Rain particles
    const rainGeo = new THREE.BufferGeometry();
    const rainPositions = [];
    const rainCount = 1000;
    
    for (let i = 0; i < rainCount; i++) {
      rainPositions.push(
        -60 + (Math.random() - 0.5) * 100,
        Math.random() * 80,
        (Math.random() - 0.5) * 60
      );
    }
    
    rainGeo.setAttribute('position', new THREE.Float32BufferAttribute(rainPositions, 3));
    
    const rainMat = new THREE.PointsMaterial({
      color: 0x6688cc,
      size: 0.3,
      transparent: true,
      opacity: 0.5
    });
    
    this.rain = new THREE.Points(rainGeo, rainMat);
    this.rain.visible = false;
    this.scene.add(this.rain);
  }

  // ===== DYNAMIC UPDATES =====
  setStormActive(active) {
    this.stormActive = active;
    this.stormGroup.visible = active;
    this.rain.visible = active;
    
    if (active) {
      this.scene.fog = new THREE.FogExp2(0x0a0a1a, 0.006);
      this.mainLight.intensity = 0.3;
      this.mainLight.color.setHex(0xff4444);
    } else {
      this.scene.fog = new THREE.FogExp2(0x050810, 0.003);
      this.mainLight.intensity = 1;
      this.mainLight.color.setHex(0x06b6d4);
    }
  }

  setContingencyDaylight(isDay) {
    this.contingencyOpen = isDay;
    if (isDay) {
      this.contLight.intensity = 0.8;
      this.contLight.color.setHex(0xf59e0b);
    } else {
      this.contLight.intensity = 0.2;
      this.contLight.color.setHex(0x334155);
    }
  }

  setMainRunwayStatus(runway1, runway2) {
    this.mainRunwaysStatus = [runway1, runway2];
    // Update visual - simple color change on runway
    if (this.mainRunway1) {
      const mat = this.mainRunway1.children[0].material;
      mat.color.setHex(runway1 ? 0x374151 : 0x7f1d1d);
      mat.emissive = new THREE.Color(runway1 ? 0x000000 : 0x450a0a);
      mat.emissiveIntensity = runway1 ? 0 : 0.5;
    }
    if (this.mainRunway2) {
      const mat = this.mainRunway2.children[0].material;
      mat.color.setHex(runway2 ? 0x374151 : 0x7f1d1d);
      mat.emissive = new THREE.Color(runway2 ? 0x000000 : 0x450a0a);
      mat.emissiveIntensity = runway2 ? 0 : 0.5;
    }
  }

  // ===== PLANE MANAGEMENT =====
  addPlane(id, type, airport, state) {
    // Remove existing
    this.removePlane(id);

    const planeGroup = new THREE.Group();
    
    // Fuselage
    const fuselageGeo = new THREE.CylinderGeometry(0.5, 0.5, 4, 6);
    const fuselageMat = new THREE.MeshStandardMaterial({
      color: type === 'arrival' ? 0x3b82f6 : 0x10b981,
      roughness: 0.3,
      metalness: 0.7,
      emissive: type === 'arrival' ? 0x1e40af : 0x064e3b,
      emissiveIntensity: 0.3
    });
    const fuselage = new THREE.Mesh(fuselageGeo, fuselageMat);
    fuselage.rotation.z = Math.PI / 2;
    planeGroup.add(fuselage);

    // Wings
    const wingGeo = new THREE.BoxGeometry(1, 0.1, 5);
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.4,
      metalness: 0.6
    });
    const wings = new THREE.Mesh(wingGeo, wingMat);
    planeGroup.add(wings);

    // Tail
    const tailGeo = new THREE.BoxGeometry(0.5, 1.5, 0.1);
    const tail = new THREE.Mesh(tailGeo, wingMat);
    tail.position.set(-1.8, 0.7, 0);
    planeGroup.add(tail);

    // Navigation lights
    const navLight1 = new THREE.PointLight(0xff0000, 0.3, 5);
    navLight1.position.set(0, 0, 2.5);
    planeGroup.add(navLight1);

    const navLight2 = new THREE.PointLight(0x00ff00, 0.3, 5);
    navLight2.position.set(0, 0, -2.5);
    planeGroup.add(navLight2);

    // Position based on state
    const airportPos = airport === 'main' ? 
      new THREE.Vector3(-60, 0, 0) : 
      new THREE.Vector3(80, 0, 0);
    
    if (state === 'holding') {
      // Circling above airport
      const angle = Math.random() * Math.PI * 2;
      const radius = 20 + Math.random() * 15;
      planeGroup.position.set(
        airportPos.x + Math.cos(angle) * radius,
        25 + Math.random() * 15,
        airportPos.z + Math.sin(angle) * radius
      );
      planeGroup.userData = { 
        id, type, state, airport,
        orbitAngle: angle, 
        orbitRadius: radius, 
        orbitSpeed: 0.5 + Math.random() * 0.3,
        orbitHeight: planeGroup.position.y,
        centerX: airportPos.x,
        centerZ: airportPos.z
      };
    } else if (state === 'landing') {
      planeGroup.position.set(
        airportPos.x + 30,
        15,
        airport === 'main' ? 25 : 15
      );
      planeGroup.userData = { 
        id, type, state, airport,
        targetX: airportPos.x,
        targetY: 0.5,
        targetZ: airport === 'main' ? 25 : 15,
        progress: 0
      };
    } else if (state === 'takeoff') {
      planeGroup.position.set(
        airportPos.x,
        0.5,
        airport === 'main' ? -25 : 15
      );
      planeGroup.userData = { 
        id, type, state, airport,
        progress: 0
      };
    } else if (state === 'diverting') {
      planeGroup.position.set(-40, 15, 0);
      planeGroup.userData = { 
        id, type, state, airport: 'contingency',
        progress: 0
      };
    }

    planeGroup.scale.set(0.8, 0.8, 0.8);
    this.scene.add(planeGroup);
    this.planes.push(planeGroup);
  }

  removePlane(id) {
    this.planes = this.planes.filter(p => {
      if (p.userData.id === id) {
        this.scene.remove(p);
        return false;
      }
      return true;
    });
  }

  // ===== UPDATE FROM SIMULATION STATE =====
  updateFromSimulation(simState) {
    if (!simState) return;
    
    // Update weather
    const activeHurricanes = simState.hurricanes.filter(h => 
      h.getStatus(simState.currentTime) === 'active'
    );
    this.setStormActive(activeHurricanes.length > 0);
    
    // Update contingency
    this.setContingencyDaylight(simState.contingencyOpen);
    
    // Update main runways
    this.setMainRunwayStatus(
      simState.mainRunways[0].operational,
      simState.mainRunways[1].operational
    );
  }

  // ===== ANIMATION =====
  animate() {
    this.animationId = requestAnimationFrame(() => this.animate());
    
    const delta = this.clock.getDelta();
    const elapsed = this.clock.getElapsedTime();

    // Camera smooth follow mouse & zoom
    this.zoomLevel += (this.targetZoomLevel - this.zoomLevel) * 0.05;
    
    // Adjust panning based on zoom level
    const targetCamX = this.mouseX * (this.zoomLevel * 0.15); 
    const targetCamY = (this.zoomLevel * 0.6) + this.mouseY * -15;
    const targetCamZ = this.zoomLevel;

    this.camera.position.x += (targetCamX - this.camera.position.x) * 0.05;
    this.camera.position.y += (targetCamY - this.camera.position.y) * 0.05;
    this.camera.position.z += (targetCamZ - this.camera.position.z) * 0.05;
    this.camera.lookAt(10, 5, 0);

    // Animate planes
    for (const plane of this.planes) {
      const ud = plane.userData;
      
      if (ud.state === 'holding') {
        // Orbit around airport
        ud.orbitAngle += ud.orbitSpeed * delta;
        plane.position.x = ud.centerX + Math.cos(ud.orbitAngle) * ud.orbitRadius;
        plane.position.z = ud.centerZ + Math.sin(ud.orbitAngle) * ud.orbitRadius;
        plane.position.y = ud.orbitHeight + Math.sin(elapsed * 0.5) * 1;
        plane.rotation.y = ud.orbitAngle + Math.PI / 2;
      }
      else if (ud.state === 'landing') {
        ud.progress += delta * 0.3;
        if (ud.progress > 1) ud.progress = 1;
        const t = ud.progress;
        plane.position.x = plane.position.x + (ud.targetX - plane.position.x) * delta;
        plane.position.y = plane.position.y + (ud.targetY - plane.position.y) * delta * 0.5;
        plane.rotation.z = -t * 0.1;
      }
      else if (ud.state === 'takeoff') {
        ud.progress += delta * 0.3;
        plane.position.x += delta * 15;
        plane.position.y += delta * 5;
        plane.rotation.z = 0.15;
        if (ud.progress > 1) {
          this.removePlane(ud.id);
        }
      }
      else if (ud.state === 'diverting') {
        ud.progress += delta * 0.15;
        if (ud.progress <= 1) {
          const t = ud.progress;
          const pathIdx = Math.min(Math.floor(t * (this.connectionPath.length - 1)), this.connectionPath.length - 1);
          const nextIdx = Math.min(pathIdx + 1, this.connectionPath.length - 1);
          const localT = (t * (this.connectionPath.length - 1)) - pathIdx;
          
          plane.position.lerpVectors(this.connectionPath[pathIdx], this.connectionPath[nextIdx], localT);
          
          // Face direction of travel
          if (nextIdx > pathIdx) {
            const dir = new THREE.Vector3().subVectors(this.connectionPath[nextIdx], this.connectionPath[pathIdx]);
            plane.rotation.y = Math.atan2(dir.x, dir.z);
          }
        }
      }
    }

    // Animate rain
    if (this.rain.visible) {
      const positions = this.rain.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        let y = positions.getY(i);
        y -= delta * 50;
        if (y < 0) y = 80;
        positions.setY(i, y);
      }
      positions.needsUpdate = true;
    }

    // Lightning
    if (this.stormActive && Math.random() < 0.003) {
      this.lightningLight.intensity = 3;
      setTimeout(() => { this.lightningLight.intensity = 0; }, 100);
      setTimeout(() => { this.lightningLight.intensity = 1.5; }, 150);
      setTimeout(() => { this.lightningLight.intensity = 0; }, 200);
    }

    // Animate storm clouds
    if (this.stormGroup.visible) {
      this.stormGroup.children.forEach((cloud, i) => {
        cloud.position.x += Math.sin(elapsed * 0.2 + i) * 0.05;
        cloud.position.z += Math.cos(elapsed * 0.15 + i) * 0.03;
      });
    }

    // Stars twinkle
    if (this.stars) {
      this.stars.rotation.y = elapsed * 0.005;
    }

    // Distance label always faces camera
    if (this.distanceLabel) {
      this.distanceLabel.lookAt(this.camera.position);
    }

    this.renderer.render(this.scene, this.camera);
  }

  onResize() {
    if (!this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  destroy() {
    if (this.animationId) cancelAnimationFrame(this.animationId);
    if (this.renderer) {
      this.renderer.dispose();
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

window.AirportVisualization = AirportVisualization;
