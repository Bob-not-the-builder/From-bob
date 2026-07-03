  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game-canvas'), antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  scene.background = new THREE.Color(0x1a1a2e);
  
    camera.position.set(10, 22, 22);
    camera.lookAt(10, 0, 8);
  
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
  scene.add(ambientLight);
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(10, 20, 10);
  dirLight.castShadow = true;
  scene.add(dirLight); 
  
  const GRID_SIZE = 20;
  const CELL_SIZE = 1;
  const grid = [];
  const towers = [];
  const units = [];
  const enemies = [];
  const projectiles = [];
  
  let gold = 200;
  let lives = 20;
  let wave = 1; 
  let selectedType = null;
  let waveRunning = false;

    const path = [
      {x:0,z:5},{x:1,z:5},{x:2,z:5},{x:3,z:5},{x:4,z:5}, 
      {x:4,z:4},{x:4,z:3},{x:4,z:2},{x:4,z:1},
      {x:5,z:1},{x:6,z:1},{x:7,z:1},{x:8,z:1},
      {x:8,z:2},{x:8,z:3},{x:8,z:4},{x:8,z:5},
      {x:9,z:5},{x:10,z:5},{x:11,z:5},{x:12,z:5},
      {x:12,z:6},{x:12,z:7},{x:12,z:8},{x:12,z:9},{x:12,z:10},{x:12,z:11},
      {x:11,z:11},{x:10,z:11},{x:9,z:11},{x:8,z:11},{x:7,z:11},{x:6,z:11},
      {x:6,z:12},{x:6,z:13},{x:6,z:14},{x:6,z:15},{x:6,z:16},{x:6,z:17},
      {x:7,z:17},{x:8,z:17},{x:9,z:17},{x:10,z:17},{x:11,z:17},
      {x:12,z:17},{x:13,z:17},{x:14,z:17},{x:15,z:17},{x:16,z:17},
      {x:17,z:17},{x:18,z:17},{x:19,z:17}
  ];  
      const pathSet = new Set(path.map(p => `${p.x},${p.z}`));

  for (let x = 0; x < GRID_SIZE; x++) {
      grid[x] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
          const isPath = pathSet.has(`${x},${z}`);
          const geo = new THREE.BoxGeometry(CELL_SIZE, 0.2, CELL_SIZE);
          const mat = new THREE.MeshLambertMaterial({ color: isPath ? 0x8B4513 : 0x2d5a27 });
          const cell = new THREE.Mesh(geo, mat);
          cell.position.set(x, 0, z);
          cell.receiveShadow = true;
          scene.add(cell); 
          grid[x][z] = { mesh: cell, occupied: isPath, isPath };
      }   
  } 

   const towerColors = { 
      sniper: 0x3498db,
      aoe: 0xe74c3c,
      slow: 0x9b59b6,
      lightning: 0xf1c40f,
      mortar: 0xe67e22,
      laser: 0x1abc9c,
      tesla: 0xecf0f1,
      wall: 0x7f8c8d
  };  
      
  const unitColors = {
      rifleman: 0x27ae60,
      medic: 0xffffff,
      rocketeer: 0xe74c3c,
      'commander-unit': 0xf39c12
  };  
  
  function placeTower(x, z, type) {
      if (grid[x][z].occupied) return;
      const cost = parseInt(document.querySelector(`[data-type="${type}"]`).dataset.cost);
      if (gold < cost) return;
      gold -= cost;
      updateHUD();
  
      const isUnit = unitColors[type] !== undefined;
      const color = isUnit ? unitColors[type] : towerColors[type];
      const geo = isUnit
          ? new THREE.CapsuleGeometry(0.2, 0.4, 4, 8)
          : new THREE.BoxGeometry(0.6, 0.8, 0.6);
      const mat = new THREE.MeshLambertMaterial({ color });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 0.5, z);
      mesh.castShadow = true;
      scene.add(mesh);
      
      const obj = { x, z, type, mesh, hp: 100, range: getRangeForType(type), damage: getDamageForType(type), fireRate: getFireRateForType(type), lastFired: 0 };
      if (isUnit) units.push(obj);
      else towers.push(obj);
      grid[x][z].occupied = true;
  }   
function getRangeForType(type) {
      const ranges = { sniper: 8, aoe: 3, slow: 4, lightning: 4, mortar: 6, laser: 7, tesla: 3, wall: 0, rifleman: 4, medic: 3, rocketeer: 6, 'commander-unit': 5 };
      return ranges[type] || 4;
  }
      
  function getDamageForType(type) {
      const dmg = { sniper: 50, aoe: 30, slow: 10, lightning: 25, mortar: 60, laser: 40, tesla: 20, wall: 0, rifleman: 15, medic: 0, rocketeer: 70, 'commander-unit': 20 };
      return dmg[type] || 10;
  }
  
  function getFireRateForType(type) {
      const rates = { sniper: 2000, aoe: 1500, slow: 1000, lightning: 800, mortar: 3000, laser: 500, tesla: 1200, wall: 9999, rifleman: 1000, medic: 2000, rocketeer: 2500, 'commander-unit': 1000 };
      return rates[type] || 1000;
  }
  
  function updateHUD() {
      document.getElementById('wave-num').textContent = wave;
      document.getElementById('gold-num').textContent = gold;
      document.getElementById('lives-num').textContent = lives;
  }
  
  document.querySelectorAll('.tower-btn').forEach(btn => {
      btn.addEventListener('click', () => {
          document.querySelectorAll('.tower-btn').forEach(b => b.classList.remove('selected'));
          btn.classList.add('selected');
          selectedType = btn.dataset.type;
      });
  }); 
 const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
          
  window.addEventListener('click', (e) => {
      if (e.target.closest('#tower-menu') || e.target.closest('#hud')) return;
      if (!selectedType) return;
      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const meshes = grid.flat().map(c => c.mesh);
      const intersects = raycaster.intersectObjects(meshes);
      if (intersects.length > 0) {
          const pos = intersects[0].object.position;
          placeTower(Math.round(pos.x), Math.round(pos.z), selectedType);
      }
  }); 
      
     function spawnEnemy(wave) {
      const hp = 50 + wave * 20;
      const speed = 0.02 + wave * 0.002;
      const geo = new THREE.SphereGeometry(0.3, 8, 8);
      const mat = new THREE.MeshLambertMaterial({ color: 0xff0000 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(path[0].x, 0.5, path[0].z);
      scene.add(mesh); 
      
      const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.15),
      new THREE.MeshBasicMaterial({ color: 0x333333, depthTest: false })
  );
  const barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.15),
      new THREE.MeshBasicMaterial({ color: 0x00ff00, depthTest: false })
  );  
      barBg.position.set(0, 1.0, 0);
      barFill.position.set(0, 1.0, 0);
      mesh.add(barBg); 
      mesh.add(barFill); 
      
      enemies.push({ mesh, hp, maxHp: hp, speed, pathIndex: 0, dead: false, barFill });
  }   

      
  function spawnWave() {
      if (waveRunning) return;
      waveRunning = true;
      let count = 5 + wave * 2;
      let spawned = 0;
      const interval = setInterval(() => {
          spawnEnemy(wave);
          spawned++;
          if (spawned >= count) clearInterval(interval);
      }, 800);
  }   
          
  document.getElementById('start-wave').addEventListener('click', spawnWave);
  function moveEnemies() {
      enemies.forEach(enemy => {
          if (enemy.dead) return;
          const target = path[enemy.pathIndex + 1];
          if (!target) {
              lives--;
              updateHUD();
              scene.remove(enemy.mesh);
              enemy.dead = true;
              return;
          }
          const dx = target.x - enemy.mesh.position.x;
          const dz = target.z - enemy.mesh.position.z;
          const dist = Math.sqrt(dx*dx + dz*dz);
          if (dist < 0.1) {
              enemy.pathIndex++;
          } else {
              enemy.mesh.position.x += (dx/dist) * enemy.speed;
              enemy.mesh.position.z += (dz/dist) * enemy.speed;
          }   
      });     
  }           
          
  function towerShoot(now) {
      const allDefenders = [...towers, ...units];
      allDefenders.forEach(tower => {
          if (tower.type === 'wall' || tower.type === 'medic') return;
          if (now - tower.lastFired < tower.fireRate) return;
          const target = enemies.find(e => !e.dead && Math.hypot(e.mesh.position.x - tower.x, e.mesh.position.z - tower.z) < tower.range);
          if (!target) return;
          tower.lastFired = now;
          target.hp -= tower.damage;
          const pct = Math.max(target.hp / target.maxHp, 0);
            target.barFill.scale.x = pct;
            target.barFill.position.x = (pct - 1) * 0.4;
            target.barFill.material.color.setHex(pct > 0.5 ? 0x00ff00 : pct > 0.25 ? 0xffaa00 : 0xff0000);
          const pGeo = new THREE.SphereGeometry(0.1, 4, 4);
          const pMat = new THREE.MeshBasicMaterial({ color: 0xffff00 });
          const proj = new THREE.Mesh(pGeo, pMat);
          proj.position.set(tower.x, 0.8, tower.z);
          scene.add(proj); 
          projectiles.push({ mesh: proj, target, speed: 0.3 });
          if (target.hp <= 0) {
              target.dead = true;
              scene.remove(target.mesh);
              gold += 10;
              updateHUD();
          }
      }); 
  }       
          
 function moveProjectiles() {
      projectiles.forEach((p, i) => {
          if (!p.target || p.target.dead) {
              scene.remove(p.mesh);
              projectiles.splice(i, 1);
              return;
          }   
          const dx = p.target.mesh.position.x - p.mesh.position.x;
          const dz = p.target.mesh.position.z - p.mesh.position.z;
          const dist = Math.sqrt(dx*dx + dz*dz);
          if (dist < 0.2) {
              scene.remove(p.mesh);
              projectiles.splice(i, 1);
          } else { 
              p.mesh.position.x += (dx/dist) * p.speed;
              p.mesh.position.z += (dz/dist) * p.speed;
          } 
      });     
  }           
          
  async function callCommander() {
      const towerList = towers.map(t => t.type);
      const unitList = units.map(u => u.type);
      const reached = 20 - lives;
      const res = await fetch('/api/commander', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wave, towers: towerList, units: unitList, enemiesReached: reached })
      }); 
      const data = await res.json(); 
      const box = document.getElementById('commander-box');
      document.getElementById('commander-text').textContent = data.message;
      box.classList.remove('hidden');
      setTimeout(() => box.classList.add('hidden'), 8000);
  }   
  function checkWaveEnd() {
      if (!waveRunning) return;
      const alive = enemies.filter(e => !e.dead);
      if (alive.length === 0 && enemies.length > 0) {
          waveRunning = false;
          enemies.length = 0;
          wave++;
          gold += 50;
          updateHUD();
          callCommander();
      }
  }

  function animate() {
      requestAnimationFrame(animate);
      const now = Date.now();
      moveEnemies();
      towerShoot(now);
      moveProjectiles();
      checkWaveEnd();
      renderer.render(scene, camera);
      enemies.forEach(e => { if (!e.dead && e.barFill) { e.barFill.parent.children.forEach(c => c.lookAt(camera.position)); } });
  }

  window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
  });

  animate();