import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ---------- Renderer / Scene / Camera ----------
const scene = new THREE.Scene();
// Desaturated, overcast sky/fog to read as tense apocalypse rather than a sunny day.
scene.background = new THREE.Color(0x6b7a82);
scene.fog = new THREE.Fog(0x6b7a82, 40, 180);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 500);
scene.add(camera); // needed so the viewmodel gun (attached as a camera child) actually renders
const EYE_HEIGHT = 1.7;

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game-canvas'), antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
scene.add(ambientLight);
const hemiLight = new THREE.HemisphereLight(0x7f93a0, 0x3a3a34, 0.65);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight(0xe8ddc8, 0.75);
sunLight.position.set(60, 100, 40);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -100;
sunLight.shadow.camera.right = 100;
sunLight.shadow.camera.top = 100;
sunLight.shadow.camera.bottom = -100;
scene.add(sunLight);

// ---------- Day / night cycle ----------
const DAY_LENGTH_SECONDS = 220; // one full day/night cycle
const SKY_DAY = new THREE.Color(0x6b7a82);
const SKY_NIGHT = new THREE.Color(0x05070c);
const FOG_DAY = new THREE.Color(0x6b7a82);
const FOG_NIGHT = new THREE.Color(0x05070c);

// ---------- Sky dome + sun/moon disc ----------
// A flat scene.background color reads fine at night but looks like an empty flat wall at
// midday with nothing to anchor it. A big inverted sphere with its own top/horizon gradient
// (fog: false so it doesn't just get flattened back into the fog color at distance) plus a
// billboarded disc that follows the sun's arc gives the sky some depth without touching any
// gameplay/lighting values - both are purely cosmetic layers on top of the existing cycle.
const SKY_TOP_DAY = new THREE.Color(0x3f6ea3);
const SKY_HORIZON_DAY = new THREE.Color(0x9fb0ba);
const SKY_TOP_NIGHT = new THREE.Color(0x02040a);
const SKY_HORIZON_NIGHT = new THREE.Color(0x0b131c);
const skyDomeMat = new THREE.ShaderMaterial({
    uniforms: {
        topColor: { value: SKY_TOP_NIGHT.clone() },
        horizonColor: { value: SKY_HORIZON_NIGHT.clone() },
    },
    vertexShader: `
        varying vec3 vWorldDir;
        void main() {
            vWorldDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldDir;
        void main() {
            float t = clamp(vWorldDir.y * 0.5 + 0.5, 0.0, 1.0);
            gl_FragColor = vec4(mix(horizonColor, topColor, pow(t, 0.55)), 1.0);
        }
    `,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(280, 24, 16), skyDomeMat);
skyDome.renderOrder = -1;
scene.add(skyDome);

function createDiscTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grd = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.85)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
}
const SUN_DISC_COLOR = new THREE.Color(0xfff2cf);
const MOON_DISC_COLOR = new THREE.Color(0xcbd8ea);
const sunMoonMat = new THREE.SpriteMaterial({
    map: createDiscTexture(),
    color: MOON_DISC_COLOR.clone(),
    fog: false,
    depthWrite: false,
    transparent: true,
});
const sunMoonSprite = new THREE.Sprite(sunMoonMat);
sunMoonSprite.scale.set(22, 22, 1);
scene.add(sunMoonSprite);

function updateDayNightCycle() {
    const t = ((performance.now() / 1000) % DAY_LENGTH_SECONDS) / DAY_LENGTH_SECONDS;
    const angle = t * Math.PI * 2;
    const sunHeight = Math.sin(angle); // -1 (midnight) to 1 (midday)
    const dayFactor = THREE.MathUtils.smoothstep(sunHeight, -0.15, 0.25); // 0 at night, 1 in daylight

    sunLight.position.set(Math.cos(angle) * 150, Math.max(15, sunHeight * 150), Math.sin(angle) * 90);
    sunLight.intensity = 0.15 + dayFactor * 0.65;
    ambientLight.intensity = 0.08 + dayFactor * 0.32;
    hemiLight.intensity = 0.15 + dayFactor * 0.5;

    scene.background.lerpColors(SKY_NIGHT, SKY_DAY, dayFactor);
    scene.fog.color.lerpColors(FOG_NIGHT, FOG_DAY, dayFactor);
    scene.fog.near = 15 + dayFactor * 25;
    scene.fog.far = 70 + dayFactor * 110;

    skyDome.position.copy(camera.position); // keep the dome centered on the player, like a skybox
    skyDomeMat.uniforms.topColor.value.lerpColors(SKY_TOP_NIGHT, SKY_TOP_DAY, dayFactor);
    skyDomeMat.uniforms.horizonColor.value.lerpColors(SKY_HORIZON_NIGHT, SKY_HORIZON_DAY, dayFactor);

    // Sun by day, moon by night - same disc, recolored/resized, following the sun's arc
    // (unclamped height so it can dip below the horizon and disappear behind the skyline).
    const discDir = new THREE.Vector3(Math.cos(angle) * 150, sunHeight * 150, Math.sin(angle) * 90).normalize();
    sunMoonSprite.position.copy(camera.position).addScaledVector(discDir, 260);
    sunMoonMat.color.lerpColors(MOON_DISC_COLOR, SUN_DISC_COLOR, dayFactor);
    const discScale = 16 + dayFactor * 10;
    sunMoonSprite.scale.set(discScale, discScale, 1);

    // Windows glow warmly once it gets dark
    const glow = 1 - dayFactor;
    windowMat.emissive.setRGB(glow * 0.9, glow * 0.55, glow * 0.15);
    windowMat.emissiveIntensity = glow * 0.8;
}

// ---------- Positional audio ----------
// All sound effects are synthesized on the fly (noise/oscillators + simple envelopes and a
// one-pole lowpass smoothing pass) rather than loaded from files - keeps the game fully
// self-contained with no external audio assets to source or license.
const listener = new THREE.AudioListener();
camera.add(listener);
const audioCtx = listener.context;

function makeBuffer(duration, fillFn) {
    const sr = audioCtx.sampleRate;
    const length = Math.max(1, Math.floor(sr * duration));
    const buffer = audioCtx.createBuffer(1, length, sr);
    fillFn(buffer.getChannelData(0), sr);
    return buffer;
}

function lowpass(data, alpha) {
    let prev = 0;
    for (let i = 0; i < data.length; i++) {
        prev += alpha * (data[i] - prev);
        data[i] = prev;
    }
}

function makeGunshotBuffer() {
    return makeBuffer(0.18, (data, sr) => {
        for (let i = 0; i < data.length; i++) {
            const t = i / sr;
            data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 28);
        }
        lowpass(data, 0.5);
        for (let i = 0; i < data.length; i++) {
            const t = i / sr;
            const thump = Math.sin(2 * Math.PI * 90 * t) * Math.exp(-t * 40);
            data[i] = Math.max(-1, Math.min(1, data[i] * 0.7 + thump * 0.6));
        }
    });
}

function makeGrowlBuffer() {
    const duration = 0.8 + Math.random() * 0.4;
    return makeBuffer(duration, (data, sr) => {
        let phase = 0;
        let freq = 60 + Math.random() * 25;
        for (let i = 0; i < data.length; i++) {
            const t = i / sr;
            freq = Math.max(45, Math.min(100, freq + (Math.random() - 0.5) * 3));
            phase += (2 * Math.PI * freq) / sr;
            const env = Math.sin(Math.PI * Math.min(1, t / duration));
            const noise = (Math.random() * 2 - 1) * 0.3;
            data[i] = (Math.sin(phase) * 0.8 + noise) * env;
        }
        lowpass(data, 0.3);
    });
}

function makeExplosionBuffer() {
    return makeBuffer(1.0, (data, sr) => {
        for (let i = 0; i < data.length; i++) {
            const t = i / sr;
            data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 3.5);
        }
        lowpass(data, 0.15);
    });
}

function makeThumpBuffer() {
    return makeBuffer(0.12, (data, sr) => {
        for (let i = 0; i < data.length; i++) {
            const t = i / sr;
            const env = Math.exp(-t * 35);
            data[i] = Math.sin(2 * Math.PI * 110 * t) * env * 0.8 + (Math.random() * 2 - 1) * env * 0.2;
        }
    });
}

function makeHitDingBuffer() {
    return makeBuffer(0.1, (data, sr) => {
        for (let i = 0; i < data.length; i++) {
            const t = i / sr;
            const env = Math.exp(-t * 30);
            data[i] = (Math.sin(2 * Math.PI * 1500 * t) * 0.6 + Math.sin(2 * Math.PI * 2200 * t) * 0.3) * env;
        }
    });
}

function makePickupBuffer() {
    return makeBuffer(0.16, (data, sr) => {
        for (let i = 0; i < data.length; i++) {
            const t = i / sr;
            const freq = 500 + t * 3500; // quick upward sweep reads as a friendly "pickup" blip
            const env = Math.exp(-t * 12) * Math.min(1, t * 40);
            data[i] = Math.sin(2 * Math.PI * freq * t) * env * 0.6;
        }
    });
}

function makeHurtBuffer() {
    return makeBuffer(0.3, (data, sr) => {
        for (let i = 0; i < data.length; i++) {
            const t = i / sr;
            const env = Math.exp(-t * 9);
            const freq = 190 - t * 90; // short downward-pitched grunt
            const tone = Math.sin(2 * Math.PI * freq * t);
            const noise = (Math.random() * 2 - 1) * 0.4;
            data[i] = (tone * 0.7 + noise) * env;
        }
        lowpass(data, 0.35);
    });
}

function makeAmbienceBuffer() {
    return makeBuffer(4.0, (data, sr) => {
        for (let i = 0; i < data.length; i++) {
            const t = i / sr;
            data[i] = Math.sin(2 * Math.PI * 55 * t) * 0.15 + (Math.random() * 2 - 1) * 0.5;
        }
        lowpass(data, 0.05);
    });
}

const gunshotBuffer = makeGunshotBuffer();
const growlBuffers = [makeGrowlBuffer(), makeGrowlBuffer(), makeGrowlBuffer()];
const explosionBuffer = makeExplosionBuffer();
const thumpBuffer = makeThumpBuffer();
const hitDingBuffer = makeHitDingBuffer();
const pickupBuffer = makePickupBuffer();
const hurtBuffer = makeHurtBuffer();
const ambienceBuffer = makeAmbienceBuffer();

const ambientAudio = new THREE.Audio(listener);
ambientAudio.setBuffer(ambienceBuffer);
ambientAudio.setLoop(true);
ambientAudio.setVolume(0.12);

let lastGunSoundTime = 0;
function playGunshot() {
    const now = performance.now();
    if (now - lastGunSoundTime < 80) return; // throttle so continuous weapons don't spam
    lastGunSoundTime = now;
    const snd = new THREE.Audio(listener);
    snd.setBuffer(gunshotBuffer);
    // Small per-shot pitch/gain jitter - without it, automatic fire replays the exact same
    // buffer back to back and reads as mechanical/repetitive.
    snd.setPlaybackRate(0.92 + Math.random() * 0.16);
    snd.setVolume(0.27 + Math.random() * 0.08);
    snd.play();
}

function playHitDing() {
    const snd = new THREE.Audio(listener);
    snd.setBuffer(hitDingBuffer);
    snd.setVolume(0.35);
    snd.play();
}

function playPickupSound() {
    const snd = new THREE.Audio(listener);
    snd.setBuffer(pickupBuffer);
    snd.setVolume(0.4);
    snd.play();
}

function playHurtSound() {
    const snd = new THREE.Audio(listener);
    snd.setBuffer(hurtBuffer);
    snd.setVolume(0.5);
    snd.play();
}

function playGrowlAt(mesh) {
    const snd = new THREE.PositionalAudio(listener);
    snd.setBuffer(growlBuffers[Math.floor(Math.random() * growlBuffers.length)]);
    snd.setRefDistance(8);
    snd.setVolume(0.7);
    mesh.add(snd);
    snd.play();
    snd.source.onended = () => { mesh.remove(snd); };
}

function playThumpAt(mesh) {
    const snd = new THREE.PositionalAudio(listener);
    snd.setBuffer(thumpBuffer);
    snd.setRefDistance(6);
    snd.setVolume(0.8);
    mesh.add(snd);
    snd.play();
    snd.source.onended = () => { mesh.remove(snd); };
}

function playExplosionAt(position) {
    const anchor = new THREE.Object3D();
    anchor.position.copy(position);
    scene.add(anchor);
    const snd = new THREE.PositionalAudio(listener);
    snd.setBuffer(explosionBuffer);
    snd.setRefDistance(15);
    snd.setVolume(1.0);
    anchor.add(snd);
    snd.play();
    snd.source.onended = () => { scene.remove(anchor); };
}

// ---------- Real CC0 models (Kenney Car Kit + Blaster Kit, both CC0) ----------
// Loaded once up front - the top-level await pauses everything below (viewmodel building,
// city generation) until these are ready, rather than swapping models in after the fact.
// Must happen before the weapons section builds viewmodels and before city generation places
// cars, both of which read these template maps.
const gltfLoader = new GLTFLoader();
const CAR_MODEL_NAMES = ['sedan', 'sedan-sports', 'hatchback-sports', 'suv', 'suv-luxury', 'taxi', 'police', 'van', 'delivery'];
const GUN_MODEL_FILES = { pistol: 'pistol', smg: 'smg', shotgun: 'shotgun', rifle: 'rifle', sniper: 'sniper', rocket: 'rocket' };
const carModelTemplates = {};
const gunModelTemplates = {};

await Promise.all([
    ...CAR_MODEL_NAMES.map(async (name) => {
        const gltf = await gltfLoader.loadAsync(`models/cars/${name}.glb`);
        carModelTemplates[name] = gltf.scene;
    }),
    ...Object.entries(GUN_MODEL_FILES).map(async ([key, file]) => {
        const gltf = await gltfLoader.loadAsync(`models/guns/${file}.glb`);
        gunModelTemplates[key] = gltf.scene;
    }),
]);

// ---------- Textures ----------
const textureLoader = new THREE.TextureLoader();
// Awaited up front (same top-level-await pattern as the car/gun models above) rather than
// fired-and-forgotten. cloneFacade() below clones these per building face and immediately
// marks the clone dirty for upload; if that clone happened before the base image had actually
// finished loading, the renderer would try to upload a still-imageless texture every frame
// until the load caught up, spamming "Texture marked for update but no image data found."
// Awaiting here guarantees the image is already present by the time generateCity() (which
// calls cloneFacade()) runs.
async function loadPBR(name, repeatX, repeatY) {
    const [diff, nor, rough] = await Promise.all([
        textureLoader.loadAsync(`textures/${name}_diff.jpg`),
        textureLoader.loadAsync(`textures/${name}_nor_gl.jpg`),
        textureLoader.loadAsync(`textures/${name}_rough.jpg`),
    ]);
    diff.colorSpace = THREE.SRGBColorSpace;
    for (const t of [diff, nor, rough]) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeatX, repeatY);
    }
    return { map: diff, normalMap: nor, roughnessMap: rough };
}

const [asphaltTex, sidewalkTex, facadeTexA, facadeTexB] = await Promise.all([
    loadPBR('asphalt_02', 6, 6),
    loadPBR('concrete_floor_worn_001', 40, 40),
    loadPBR('concrete_wall_004', 1, 1),
    loadPBR('brick_wall_006', 1, 1),
]);

// Procedural mottled/grimy texture for zombie skin & clothing (multiplies with per-instance tint)
function createGrimeTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 500; i++) {
        const x = Math.random() * size, y = Math.random() * size;
        const r = Math.random() * 5 + 1;
        const shade = Math.floor(110 + Math.random() * 110);
        ctx.fillStyle = `rgba(${shade},${shade},${shade},${Math.random() * 0.5 + 0.2})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    for (let i = 0; i < 25; i++) {
        const x = Math.random() * size, y = Math.random() * size;
        const r = Math.random() * 4 + 1.5;
        ctx.fillStyle = `rgba(110,15,15,${Math.random() * 0.4 + 0.3})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
}
const zombieGrimeTex = createGrimeTexture();

// ---------- City generation ----------
const BLOCK_SIZE = 14;      // building footprint area per block
const ROAD_WIDTH = 8;
const CELL = BLOCK_SIZE + ROAD_WIDTH;
// City progression: the developed footprint grows each boss cycle, capped at "Big City".
// The world's outer geometry (hills/boundary/ground) is sized for the max tier up front so
// none of it ever needs to be touched - only the buildings/roads/cars inside it regenerate.
const CITY_TIER_BLOCKS = [3, 5, 6, 7, 9];
const MAX_CITY_BLOCKS = CITY_TIER_BLOCKS[CITY_TIER_BLOCKS.length - 1];
const MAX_CITY_HALF = (MAX_CITY_BLOCKS * CELL) / 2;
const HILL_RING = MAX_CITY_HALF + 45;
const WORLD_BOUNDARY = HILL_RING + 35; // invisible wall - movement is clamped to this radius
const WORLD_HALF = WORLD_BOUNDARY + 20; // ground mesh extends past the wall so there's no visible edge

let cityProgression = 0; // index into CITY_TIER_BLOCKS, advances on each boss defeat
let CITY_BLOCKS = CITY_TIER_BLOCKS[0];
let CITY_HALF = (CITY_BLOCKS * CELL) / 2;
let PLAZA_INDEX = Math.floor(CITY_BLOCKS / 2); // center block kept open as plaza

const buildings = []; // { mesh, minX, maxX, minZ, maxZ }
const cars = [];      // { mesh, minX, maxX, minZ, maxZ, exploded }
let cityMeshes = []; // every mesh/group the current city tier created, for disposal on regen

// Some geometries/materials (e.g. car wheels/glass/lights) are shared module-level constants
// reused across every instance rather than created fresh per object - never dispose those.
const protectedResources = new Set();

function disposeObject3D(obj) {
    obj.traverse((child) => {
        if (child.geometry && !protectedResources.has(child.geometry)) child.geometry.dispose();
        if (child.material) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) {
                if (protectedResources.has(m)) continue;
                m.map?.dispose();
                m.normalMap?.dispose();
                m.roughnessMap?.dispose();
                m.dispose();
            }
        }
    });
    scene.remove(obj);
}

function blockCenter(i) {
    return -CITY_HALF + i * CELL + CELL / 2;
}

function cloneFacade(base, w, h) {
    const maps = {};
    for (const key of ['map', 'normalMap', 'roughnessMap']) {
        const tex = base[key].clone();
        tex.needsUpdate = true;
        tex.repeat.set(w / 4, h / 4);
        maps[key] = tex;
    }
    return maps;
}

// Mostly low/mid-rise, with the occasional skyscraper for skyline variety
function randomBuildingHeight() {
    const roll = Math.random();
    if (roll < 0.08) return 34 + Math.random() * 20;
    if (roll < 0.55) return 5 + Math.random() * 6;
    return 11 + Math.random() * 12;
}

function addBuildingBox(cx, cz, w, d, minY, maxY, facade) {
    const h = maxY - minY;
    const geo = new THREE.BoxGeometry(w, h, d);
    // BoxGeometry material groups: 0/1 = +x/-x (side faces, width=d), 2/3 = +y/-y (top/bottom),
    // 4/5 = +z/-z (front/back faces, width=w). Use each face pair's actual width so brick/concrete
    // scale matches on adjacent walls instead of one averaged repeat value for the whole box.
    const sideMaps = cloneFacade(facade, d, h);
    const frontBackMaps = cloneFacade(facade, w, h);
    const sideMat = new THREE.MeshStandardMaterial(sideMaps);
    const frontBackMat = new THREE.MeshStandardMaterial(frontBackMaps);
    const topBottomMat = new THREE.MeshStandardMaterial(cloneFacade(facade, (w + d) / 2, (w + d) / 2));
    const mesh = new THREE.Mesh(geo, [sideMat, sideMat, topBottomMat, topBottomMat, frontBackMat, frontBackMat]);
    mesh.position.set(cx, minY + h / 2, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    cityMeshes.push(mesh);
    return { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY, maxY };
}

function addBuilding(cx, cz, w, d, h) {
    const facade = Math.random() < 0.5 ? facadeTexA : facadeTexB;
    const tiers = [];
    const isSkyscraper = h > 30;
    if (isSkyscraper) {
        // NYC-style stepped setback massing: each tier sits back from the one below
        const h1 = h * (0.45 + Math.random() * 0.1);
        const h2 = h * (0.28 + Math.random() * 0.07);
        const h3 = h - h1 - h2;
        tiers.push(addBuildingBox(cx, cz, w, d, 0, h1, facade));
        tiers.push(addBuildingBox(cx, cz, w * 0.72, d * 0.72, h1, h1 + h2, facade));
        tiers.push(addBuildingBox(cx, cz, w * 0.46, d * 0.46, h1 + h2, h, facade));
    } else {
        tiers.push(addBuildingBox(cx, cz, w, d, 0, h, facade));
    }
    const building = {
        tiers,
        minX: cx - w / 2, maxX: cx + w / 2,
        minZ: cz - d / 2, maxZ: cz + d / 2,
        minY: 0, maxY: h,
        enterable: false,
        hasLadder: false,
    };

    // Interior access: single-tier buildings only (skyscraper setbacks make the footprint
    // change per-floor, which the simple stairwell model below doesn't account for). Most
    // buildings in a split city block are small (down to ~4.5 units) - a 6-unit floor with a
    // shrunk stairwell still fits fine, so the size floor here is deliberately low; without
    // it, only the sparse handful of full-block buildings could ever qualify and most city
    // layouts would end up with zero enterable buildings at all.
    if (!isSkyscraper && w >= 6 && d >= 6 && h >= FLOOR_HEIGHT * 2 && Math.random() < 0.55) {
        makeEnterable(building, cx, cz, w, d, h);
    }
    // Exterior fire escape to the roof - independent of interior access.
    if (h >= 6 && Math.random() < 0.2) {
        addLadder(building);
    }

    buildings.push(building);
}

// ---------- Building interiors (doors, floors, stairs, furniture) ----------
const doorMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.8 });
const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.55 });
const floorSlabMat = new THREE.MeshStandardMaterial({ color: 0x55554e, roughness: 0.85 });
const stairMat = new THREE.MeshStandardMaterial({ color: 0x3a3a36, roughness: 0.7 });
const furnitureMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.85 });
const ladderRailMat = new THREE.MeshStandardMaterial({ color: 0x2e2a26, roughness: 0.6, metalness: 0.5 });
const ladderRungMat = new THREE.MeshStandardMaterial({ color: 0xe8c020, roughness: 0.5, metalness: 0.2 });
// Shared across every building's interior/ladder - protect from disposal during city
// regeneration (same bug class as the car/gun shared materials fixed earlier).
for (const shared of [doorMat, doorFrameMat, floorSlabMat, stairMat, furnitureMat, ladderRailMat, ladderRungMat]) {
    protectedResources.add(shared);
}

function makeEnterable(b, cx, cz, w, d, h) {
    b.enterable = true;

    // Scale door/stairwell to the building's actual footprint instead of assuming a fixed
    // minimum size - lets the fallback below force *any* single-tier building enterable
    // (needed because an unlucky city layout can otherwise end up with nothing large enough
    // to meet the normal random-roll's size threshold at all).
    const minSpan = Math.min(w, d);
    const doorWidth = Math.min(2.2, minSpan * 0.4);
    // Normally addLadder (called after this, in the main per-building pass) picks its axis
    // perpendicular to an existing door. But the deterministic "force one building enterable"
    // fallback below can run makeEnterable on a building that already has a ladder from that
    // earlier pass - so mirror the same avoidance here too, in whichever order they land.
    const avoidAxis = b.hasLadder ? b.ladderSegments[0].axis : null;
    const doorAxis = avoidAxis ? (avoidAxis === 'x' ? 'z' : 'x') : (Math.random() < 0.5 ? 'x' : 'z');
    if (doorAxis === 'x') {
        b.door = { axis: 'x', lo: cx - doorWidth / 2, hi: cx + doorWidth / 2 };
    } else {
        b.door = { axis: 'z', lo: cz - doorWidth / 2, hi: cz + doorWidth / 2 };
    }

    // Stairwell tucked in a corner; the ramp progresses along its Z span.
    const swSize = Math.min(2.6, minSpan * 0.45);
    const cornerX = cx + (w / 2 - swSize / 2 - 0.5);
    const cornerZ = cz + (d / 2 - swSize / 2 - 0.5);
    b.stairwell = {
        minX: cornerX - swSize / 2, maxX: cornerX + swSize / 2,
        minZ: cornerZ - swSize / 2, maxZ: cornerZ + swSize / 2,
        lo: cornerZ - swSize / 2, hi: cornerZ + swSize / 2,
    };

    // Evenly spaced floors, capped at 4, with the top one snapped to the real roof height
    // so the stairwell leads seamlessly onto the rooftop.
    const floorCount = Math.min(4, Math.max(1, Math.floor(h / FLOOR_HEIGHT)));
    const floorHeights = [0];
    for (let f = 1; f < floorCount; f++) floorHeights.push(f * FLOOR_HEIGHT);
    floorHeights.push(h);
    b.floorHeights = floorHeights;

    generateBuildingInterior(b, cx, cz, w, d);
}

const doorLightMat = new THREE.MeshStandardMaterial({ color: 0xffdd88, emissive: 0xffdd88, emissiveIntensity: 0.9 });
protectedResources.add(doorLightMat);

function generateBuildingInterior(b, cx, cz, w, d) {
    const doorH = 2.4;
    const doorWidth = b.door.hi - b.door.lo;
    // A light-colored frame, proud of the wall but set slightly behind the door plane itself,
    // reads as an obvious rectangular opening against dark brick/concrete facades - a plain
    // dark door plane alone blended in almost invisibly, especially next to the equally-dark
    // window squares.
    const frameMesh = new THREE.Mesh(new THREE.PlaneGeometry(doorWidth + 0.3, doorH + 0.25), doorFrameMat);
    const doorMesh = new THREE.Mesh(new THREE.PlaneGeometry(doorWidth, doorH), doorMat);
    let doorRotY = 0;
    if (b.door.axis === 'x') {
        const onMinFace = Math.abs(b.minZ) < Math.abs(b.maxZ);
        const faceZ = onMinFace ? b.minZ : b.maxZ;
        const sign = onMinFace ? 1 : -1;
        frameMesh.position.set(cx, doorH / 2, faceZ + sign * 0.03);
        doorMesh.position.set(cx, doorH / 2, faceZ + sign * 0.07);
        doorRotY = onMinFace ? 0 : Math.PI;
        frameMesh.rotation.y = doorRotY;
        doorMesh.rotation.y = doorRotY;
    } else {
        const onMinFace = Math.abs(b.minX) < Math.abs(b.maxX);
        const faceX = onMinFace ? b.minX : b.maxX;
        const sign = onMinFace ? 1 : -1;
        doorRotY = onMinFace ? Math.PI / 2 : -Math.PI / 2;
        frameMesh.rotation.y = doorRotY;
        doorMesh.rotation.y = doorRotY;
        frameMesh.position.set(faceX + sign * 0.03, doorH / 2, cz);
        doorMesh.position.set(faceX + sign * 0.07, doorH / 2, cz);
    }
    scene.add(frameMesh);
    cityMeshes.push(frameMesh);
    scene.add(doorMesh);
    cityMeshes.push(doorMesh);

    // A small lit fixture above the doorway makes entrances noticeably easier to spot,
    // especially against a dark brick/concrete wall or at night.
    const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.14), doorLightMat);
    const outward = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(0, doorRotY, 0));
    fixture.position.set(
        doorMesh.position.x + outward.x * 0.1,
        doorH + 0.15,
        doorMesh.position.z + outward.z * 0.1
    );
    scene.add(fixture);
    cityMeshes.push(fixture);
    const doorLight = new THREE.PointLight(0xffcc66, 1.4, 7);
    doorLight.position.copy(fixture.position);
    scene.add(doorLight);
    cityMeshes.push(doorLight);

    const fh = b.floorHeights;
    for (let f = 0; f < fh.length; f++) {
        const y = fh[f];
        if (f > 0) {
            const slab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.2, d - 0.4), floorSlabMat);
            slab.position.set(cx, y, cz);
            scene.add(slab);
            cityMeshes.push(slab);

            for (let i = 0; i < 3; i++) {
                const px = cx + (Math.random() - 0.5) * (w - 2.4);
                const pz = cz + (Math.random() - 0.5) * (d - 2.4);
                if (px > b.stairwell.minX - 1 && px < b.stairwell.maxX + 1 &&
                    pz > b.stairwell.minZ - 1 && pz < b.stairwell.maxZ + 1) continue;
                const fw = 0.6 + Math.random() * 0.6, fhh = 0.4 + Math.random() * 0.6, fd = 0.4 + Math.random() * 0.5;
                const furn = new THREE.Mesh(new THREE.BoxGeometry(fw, fhh, fd), furnitureMat);
                furn.position.set(px, y + fhh / 2 + 0.1, pz);
                furn.castShadow = true;
                scene.add(furn);
                cityMeshes.push(furn);
            }
        }
        if (f < fh.length - 1) addStairRamp(b.stairwell, fh[f], fh[f + 1]);
    }
}

function addStairRamp(sw, y0, y1) {
    const run = sw.hi - sw.lo;
    const rise = y1 - y0;
    const length = Math.sqrt(run * run + rise * rise);
    const width = sw.maxX - sw.minX;
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(width, 0.15, length), stairMat);
    ramp.position.set((sw.minX + sw.maxX) / 2, (y0 + y1) / 2 + 0.1, (sw.lo + sw.hi) / 2);
    ramp.rotation.x = -Math.atan2(rise, run);
    scene.add(ramp);
    cityMeshes.push(ramp);
}

// Builds the rails/rungs/brackets/fixture for one vertical run of ladder, from bottomY to
// topY, mounted at (lx, lz) on the given wall face. Used once per tier on a stepped
// skyscraper (see addLadder) so each run actually terminates at a real wall instead of
// continuing straight up through empty air where the tier above has set back.
function buildLadderSegmentMeshes(lx, lz, axis, faceSign, bottomY, topY) {
    const h = topY - bottomY;
    const railOffset = 0.16 * faceSign; // standoff from the wall
    const railSpread = 0.22; // half-distance between the two side rails
    const rungSpacing = 0.9;
    const rungCount = Math.max(1, Math.floor(h / rungSpacing));

    // Two continuous side rails - a real fire-escape ladder's most identifying feature, and
    // a continuous vertical line reads far better from a distance than scattered rungs alone.
    for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.06), ladderRailMat);
        rail.position.set(lx, bottomY + h / 2, lz);
        if (axis === 'x') { rail.position.x += side * railSpread; rail.position.z += railOffset; }
        else { rail.position.z += side * railSpread; rail.position.x += railOffset; }
        scene.add(rail);
        cityMeshes.push(rail);
    }

    // Rungs in safety yellow - real permanent ladders are commonly painted this way (OSHA-
    // style), and it doubles as a strong, game-readable "this is climbable" cue.
    for (let i = 0; i <= rungCount; i++) {
        const y = bottomY + Math.min(h, i * rungSpacing);
        const rung = new THREE.Mesh(
            new THREE.BoxGeometry(axis === 'x' ? 0.5 : 0.07, 0.05, axis === 'x' ? 0.07 : 0.5),
            ladderRungMat
        );
        rung.position.set(lx, y, lz);
        if (axis === 'x') rung.position.z += railOffset; else rung.position.x += railOffset;
        scene.add(rung);
        cityMeshes.push(rung);
    }

    // Wall-mounting brackets plus a small landing platform at each floor level, like a real
    // fire escape - also gives the eye something bigger than thin rails to catch on.
    const floorCount = Math.max(1, Math.floor(h / FLOOR_HEIGHT));
    for (let f = 0; f <= floorCount; f++) {
        const y = bottomY + Math.min(h, f * FLOOR_HEIGHT);
        const bracket = new THREE.Mesh(
            new THREE.BoxGeometry(axis === 'x' ? 0.08 : 0.4, 0.06, axis === 'x' ? 0.4 : 0.08),
            ladderRailMat
        );
        bracket.position.set(lx, y, lz);
        if (axis === 'x') bracket.position.z += railOffset * 0.5; else bracket.position.x += railOffset * 0.5;
        scene.add(bracket);
        cityMeshes.push(bracket);

        if (f > 0 && y < bottomY + h - 0.5) {
            const platform = new THREE.Mesh(
                new THREE.BoxGeometry(axis === 'x' ? 0.9 : 0.7, 0.06, axis === 'x' ? 0.7 : 0.9),
                ladderRailMat
            );
            platform.position.set(lx, y + 0.03, lz);
            if (axis === 'x') platform.position.z += railOffset * 2.2; else platform.position.x += railOffset * 2.2;
            scene.add(platform);
            cityMeshes.push(platform);
        }
    }

    // A small lit fixture near the base, mirroring the doorway treatment above - without it
    // ladders had no dedicated light source and vanished against a dark wall at night.
    const fixtureOffset = railOffset * 2.4;
    const fixtureY = bottomY + Math.min(2.2, Math.max(0.6, h - 0.3));
    const ladderFixture = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.14), doorLightMat);
    ladderFixture.position.set(lx, fixtureY, lz);
    if (axis === 'x') ladderFixture.position.z += fixtureOffset;
    else ladderFixture.position.x += fixtureOffset;
    scene.add(ladderFixture);
    cityMeshes.push(ladderFixture);
    const ladderLight = new THREE.PointLight(0xffcc66, 1.4, 7);
    ladderLight.position.copy(ladderFixture.position);
    scene.add(ladderLight);
    cityMeshes.push(ladderLight);
}

function addLadder(b) {
    // If the building has a ground-floor door, mount the ladder on a perpendicular wall so
    // the two features can never land on the same face and overlap.
    const axis = b.door ? (b.door.axis === 'x' ? 'z' : 'x') : (Math.random() < 0.5 ? 'x' : 'z');
    const side = Math.random() < 0.5 ? -1 : 1; // -1 = min face, 1 = max face

    b.hasLadder = true;
    b.ladderSegments = [];

    // One ladder run per tier. Tiers are concentric (same center, shrinking width/depth), so
    // mounting every run on the same axis+side means each run's top lands right on that
    // tier's own roof - the exposed terrace ring left by the tier above setting back - instead
    // of floating past it in midair. Climbing to the top of a skyscraper then means: climb a
    // run, step off onto that tier's terrace, walk in to the next (inset) tier's wall, and
    // climb again.
    for (const tier of b.tiers) {
        let lx, lz;
        if (axis === 'x') {
            lz = side < 0 ? tier.minZ : tier.maxZ;
            lx = (tier.minX + tier.maxX) / 2;
        } else {
            lx = side < 0 ? tier.minX : tier.maxX;
            lz = (tier.minZ + tier.maxZ) / 2;
        }
        buildLadderSegmentMeshes(lx, lz, axis, side, tier.minY, tier.maxY);
        b.ladderSegments.push({ x: lx, z: lz, axis, bottomY: tier.minY, topY: tier.maxY });
    }
}

// Real CC0 models (Kenney Car Kit), scaled up ~1.7x to match this world's established street/
// building proportions (the source models are modeled a bit smaller than our scale). Each
// model's own geometry/material is shared across every instance of that model - protected
// from disposal (see disposeObject3D) so exploding one car doesn't corrupt the others.
const CAR_SCALE = 1.7;
let carResourcesProtected = false;

function addCar(cx, cz, rotY) {
    if (!carResourcesProtected) {
        for (const template of Object.values(carModelTemplates)) {
            template.traverse((child) => {
                if (child.geometry) protectedResources.add(child.geometry);
                if (child.material) {
                    for (const m of Array.isArray(child.material) ? child.material : [child.material]) {
                        protectedResources.add(m);
                    }
                }
            });
        }
        carResourcesProtected = true;
    }

    const modelName = CAR_MODEL_NAMES[Math.floor(Math.random() * CAR_MODEL_NAMES.length)];
    const group = carModelTemplates[modelName].clone(true);
    group.scale.setScalar(CAR_SCALE);
    group.traverse((child) => {
        if (child.isMesh) child.castShadow = true;
    });
    group.position.set(cx, 0, cz);
    group.rotation.y = rotY;
    scene.add(group);
    cityMeshes.push(group);

    const box = new THREE.Box3().setFromObject(group);
    cars.push({
        mesh: group,
        minX: box.min.x, maxX: box.max.x,
        minZ: box.min.z, maxZ: box.max.z,
        minY: 0, maxY: box.max.y,
        health: 60,
        exploded: false,
    });
}

// Ground
const groundGeo = new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2, 1, 1);
const groundMat = new THREE.MeshStandardMaterial({ ...sidewalkTex });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Roads (lighter strips over the ground at each row/col)
// Tile density (repeats per world unit) so both orientations read at matching brick/tile scale
// instead of sharing one texture instance whose UVs run 0-1 regardless of plane dimensions.
const ROAD_TILE_DENSITY = 6 / 8; // matches original loadPBR('asphalt_02', 6, 6) on an 8-wide road
function makeRoadMaterial(width, length) {
    const maps = {};
    for (const key of ['map', 'normalMap', 'roughnessMap']) {
        const tex = asphaltTex[key].clone();
        tex.needsUpdate = true;
        tex.repeat.set(width * ROAD_TILE_DENSITY, length * ROAD_TILE_DENSITY);
        maps[key] = tex;
    }
    return new THREE.MeshStandardMaterial(maps);
}
function generateRoads() {
    for (let i = 0; i < CITY_BLOCKS; i++) {
        const c = blockCenter(i);
        const roadHLength = CITY_BLOCKS * CELL;
        const roadH = new THREE.Mesh(
            new THREE.PlaneGeometry(roadHLength, ROAD_WIDTH),
            makeRoadMaterial(roadHLength, ROAD_WIDTH)
        );
        roadH.rotation.x = -Math.PI / 2;
        roadH.position.set(0, 0.01, c + BLOCK_SIZE / 2 + ROAD_WIDTH / 2);
        scene.add(roadH);
        cityMeshes.push(roadH);
        const roadVLength = CITY_BLOCKS * CELL;
        const roadV = new THREE.Mesh(
            new THREE.PlaneGeometry(ROAD_WIDTH, roadVLength),
            makeRoadMaterial(ROAD_WIDTH, roadVLength)
        );
        roadV.rotation.x = -Math.PI / 2;
        roadV.position.set(c + BLOCK_SIZE / 2 + ROAD_WIDTH / 2, 0.011, 0);
        scene.add(roadV);
        cityMeshes.push(roadV);
    }
}

// Buildings, one or more per block, skip plaza block
function generateBuildingsAndCars() {
    for (let ix = 0; ix < CITY_BLOCKS; ix++) {
        for (let iz = 0; iz < CITY_BLOCKS; iz++) {
            if (ix === PLAZA_INDEX && iz === PLAZA_INDEX) continue;
            const bx = blockCenter(ix);
            const bz = blockCenter(iz);
            // split the block into a 2x2 sub-grid of buildings sometimes, for density
            const split = Math.random() < 0.6;
            if (split) {
                const sub = BLOCK_SIZE / 2 - 0.6;
                for (let sx = -1; sx <= 1; sx += 2) {
                    for (let sz = -1; sz <= 1; sz += 2) {
                        if (Math.random() < 0.15) continue; // occasional gap
                        const w = sub * (0.7 + Math.random() * 0.3);
                        const d = sub * (0.7 + Math.random() * 0.3);
                        const h = randomBuildingHeight();
                        const cx = bx + sx * (BLOCK_SIZE / 4);
                        const cz = bz + sz * (BLOCK_SIZE / 4);
                        addBuilding(cx, cz, w, d, h);
                    }
                }
            } else {
                const w = BLOCK_SIZE * (0.7 + Math.random() * 0.25);
                const d = BLOCK_SIZE * (0.7 + Math.random() * 0.25);
                const h = randomBuildingHeight();
                addBuilding(bx, bz, w, d, h);
            }
            // parked car along one edge of the block, on the road
            if (Math.random() < 0.8) {
                const alongX = Math.random() < 0.5;
                const offset = BLOCK_SIZE / 2 + ROAD_WIDTH / 2;
                const jitter = (Math.random() - 0.5) * CELL * 0.5;
                if (alongX) addCar(bx + jitter, bz + offset, Math.PI / 2);
                else addCar(bx + offset, bz + jitter, 0);
            }
        }
    }

    // The per-building roll can occasionally produce a city with zero enterable buildings -
    // guarantee at least one by forcing the largest eligible candidate if that happens.
    if (!buildings.some((b) => b.enterable)) {
        const candidates = buildings.filter((b) => b.tiers.length === 1 && b.maxY >= FLOOR_HEIGHT);
        if (candidates.length > 0) {
            const chosen = candidates.reduce((best, b) => {
                const area = (b.maxX - b.minX) * (b.maxZ - b.minZ);
                const bestArea = (best.maxX - best.minX) * (best.maxZ - best.minZ);
                return area > bestArea ? b : best;
            });
            const cx = (chosen.minX + chosen.maxX) / 2, cz = (chosen.minZ + chosen.maxZ) / 2;
            makeEnterable(chosen, cx, cz, chosen.maxX - chosen.minX, chosen.maxZ - chosen.minZ, chosen.maxY);
        }
    }
}

// Windows: instanced for performance across potentially hundreds of buildings
const FLOOR_HEIGHT = 3;
const WINDOW_SPACING = 2.4;
const windowDummy = new THREE.Object3D();
const windowMatrices = [];

function addWindowsForFace(faceWidth, faceHeight, faceCenter, faceNormalAxis, faceSign, baseY) {
    const margin = baseY === 0 ? 2 : 0.6; // ground floor gets a taller street-level clearance
    const usableHeight = faceHeight - margin - 0.6;
    const rows = Math.max(1, Math.floor(usableHeight / FLOOR_HEIGHT));
    const cols = Math.max(1, Math.floor((faceWidth - 2) / WINDOW_SPACING));
    const rowSpacing = usableHeight / rows;
    const colSpacing = faceWidth / cols;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const alongFace = -faceWidth / 2 + colSpacing * (c + 0.5);
            const y = baseY + margin + rowSpacing * (r + 0.5);
            if (faceNormalAxis === 'z') {
                windowDummy.position.set(faceCenter.x + alongFace, y, faceCenter.z + 0.06 * faceSign);
                windowDummy.rotation.y = faceSign > 0 ? 0 : Math.PI;
            } else {
                windowDummy.position.set(faceCenter.x + 0.06 * faceSign, y, faceCenter.z + alongFace);
                windowDummy.rotation.y = faceSign > 0 ? Math.PI / 2 : -Math.PI / 2;
            }
            windowDummy.updateMatrix();
            windowMatrices.push(windowDummy.matrix.clone());
        }
    }
}

const windowGeo = new THREE.PlaneGeometry(1.3, 1.7);
const windowMat = new THREE.MeshStandardMaterial({ color: 0x1a2436, roughness: 0.25, metalness: 0.3 });
let windowMesh = null;

function generateWindows() {
    windowMatrices.length = 0;
    for (const b of buildings) {
        for (const t of b.tiers) {
            const w = t.maxX - t.minX, d = t.maxZ - t.minZ, h = t.maxY - t.minY;
            const cx = (t.minX + t.maxX) / 2, cz = (t.minZ + t.maxZ) / 2;
            addWindowsForFace(w, h, { x: cx, z: t.minZ }, 'z', -1, t.minY);
            addWindowsForFace(w, h, { x: cx, z: t.maxZ }, 'z', 1, t.minY);
            addWindowsForFace(d, h, { x: t.minX, z: cz }, 'x', -1, t.minY);
            addWindowsForFace(d, h, { x: t.maxX, z: cz }, 'x', 1, t.minY);
        }
    }
    // windowGeo/windowMat are shared across regenerations, so just detach the old instanced
    // mesh from the scene rather than disposing its (shared) geometry/material.
    if (windowMesh) scene.remove(windowMesh);
    windowMesh = new THREE.InstancedMesh(windowGeo, windowMat, windowMatrices.length);
    windowMatrices.forEach((m, i) => windowMesh.setMatrixAt(i, m));
    windowMesh.instanceMatrix.needsUpdate = true;
    scene.add(windowMesh);
}

// Ammo crates: scattered around the city streets, refill the currently-held gun's reserve
const ammoCrates = [];
const AMMO_RESPAWN_MS = 25000;
const AMMO_PICKUP_RADIUS = 1.4;

function addAmmoCrate(x, y, z) {
    const group = new THREE.Group();
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x4a5a2a, roughness: 0.8 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd8a821, roughness: 0.6 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), crateMat);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.52), stripeMat);
    box.castShadow = true;
    group.add(box, stripe);
    group.position.set(x, y + 0.2, z);
    scene.add(group);

    ammoCrates.push({ mesh: group, x, y, z, active: true, respawnAt: 0 });
}

function addStreetAmmoCrate() {
    let x, z, tries = 0;
    do {
        x = (Math.random() - 0.5) * (CITY_HALF - 6) * 2;
        z = (Math.random() - 0.5) * (CITY_HALF - 6) * 2;
        tries++;
    } while (collidesWithSolids(x, z, 1) && tries < 20);
    addAmmoCrate(x, 0, z);
}

// Once a building has real floors to search, give it a real reason to be searched.
function addIndoorAmmoCrates() {
    for (const b of buildings) {
        if (!b.enterable) continue;
        if (Math.random() < 0.5) continue; // not every enterable building has one
        const floorIdx = 1 + Math.floor(Math.random() * (b.floorHeights.length - 1));
        const y = b.floorHeights[floorIdx];
        const px = b.minX + 1.5 + Math.random() * (b.maxX - b.minX - 3);
        const pz = b.minZ + 1.5 + Math.random() * (b.maxZ - b.minZ - 3);
        addAmmoCrate(px, y, pz);
    }
}

function generateAmmoCrates() {
    for (const crate of ammoCrates) disposeObject3D(crate.mesh);
    ammoCrates.length = 0;
    for (let i = 0; i < 8; i++) addStreetAmmoCrate();
    addIndoorAmmoCrates();
}

// Rebuilds the developed city footprint (buildings/roads/cars/windows/ammo) at the current
// progression tier. Hills/ground/world-boundary never change - only what's called here does.
function generateCity() {
    for (const m of cityMeshes) disposeObject3D(m);
    cityMeshes = [];
    buildings.length = 0;
    cars.length = 0;

    CITY_BLOCKS = CITY_TIER_BLOCKS[Math.min(cityProgression, CITY_TIER_BLOCKS.length - 1)];
    CITY_HALF = (CITY_BLOCKS * CELL) / 2;
    PLAZA_INDEX = Math.floor(CITY_BLOCKS / 2);

    generateRoads();
    generateBuildingsAndCars();
    generateWindows();
    generateAmmoCrates();
    computeSpawnPoints();
}

function updateAmmoCrates() {
    const now = performance.now();
    for (const crate of ammoCrates) {
        if (crate.active) {
            crate.mesh.rotation.y = now / 800;
            crate.mesh.position.y = crate.y + 0.2 + Math.sin(now / 400) * 0.06;
            const dx = player.pos.x - crate.x, dz = player.pos.z - crate.z, dy = player.pos.y - crate.y;
            if (Math.hypot(dx, dz) < AMMO_PICKUP_RADIUS && Math.abs(dy) < 2) {
                const gun = WEAPONS[currentGunKey];
                const state = ammoState[currentGunKey];
                if (state.reserve < gun.reserve) {
                    state.reserve = Math.min(gun.reserve, state.reserve + Math.round(gun.reserve * 0.4));
                    updateWeaponHud();
                    flashAmmoPickup();
                }
                crate.active = false;
                crate.mesh.visible = false;
                crate.respawnAt = now + AMMO_RESPAWN_MS;
            }
        } else if (now >= crate.respawnAt) {
            crate.active = true;
            crate.mesh.visible = true;
        }
    }
}

// Hills ringing the outskirts
const grassTex = await loadPBR('aerial_grass_rock', 5, 3);
const hills = []; // { mesh, x, z, radius, height }
function addHill(x, z, radius, height) {
    // Dome (upper hemisphere) with layered-sine bumps for an organic, non-geometric look
    const geo = new THREE.SphereGeometry(radius, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const bump = 1 + Math.sin(vx * 1.1 + x) * Math.cos(vz * 1.3 + z) * 0.09
            + Math.sin(vx * 0.5 + vz * 0.7 + z) * 0.06;
        pos.setXYZ(i, vx * bump, vy, vz * bump);
    }
    geo.scale(1, height / radius, 1);
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({ ...cloneFacade(grassTex, radius / 3, radius / 3) });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 0, z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);
    hills.push({ x, z, radius, height });
}
const hillCount = 14;
for (let i = 0; i < hillCount; i++) {
    const angle = (i / hillCount) * Math.PI * 2;
    const x = Math.cos(angle) * HILL_RING;
    const z = Math.sin(angle) * HILL_RING;
    addHill(x, z, 14 + Math.random() * 10, 8 + Math.random() * 10);
}

function terrainHeightAt(x, z) {
    let h = 0;
    for (const hill of hills) {
        const dx = x - hill.x, dz = z - hill.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < hill.radius) {
            const t = Math.sqrt(1 - (dist / hill.radius) ** 2);
            h = Math.max(h, t * hill.height);
        }
    }
    return h;
}

// ---------- Player state ----------
const player = {
    pos: new THREE.Vector3(blockCenter(PLAZA_INDEX), 0, blockCenter(PLAZA_INDEX)),
    velY: 0,
    grounded: true,
    yaw: 0,
    pitch: 0,
    health: 100,
    maxHealth: 100,
    points: 0,
    radius: 0.45,
    speed: 6,
    alive: true,
    grenades: 3,
    climbing: false,
};

const keys = {};
window.addEventListener('keydown', (e) => { keys[e.code] = true; onKeyDown(e); });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// ---------- HUD ----------
const healthBar = document.getElementById('health-bar');
const waveNumEl = document.getElementById('wave-num');
const pointsNumEl = document.getElementById('points-num');
const ammoDisplay = document.getElementById('ammo-display');
const weaponNameEl = document.getElementById('weapon-name');
const weaponToolbarEl = document.getElementById('weapon-toolbar');

function updateTopHud() {
    healthBar.style.width = `${Math.max(0, (player.health / player.maxHealth) * 100)}%`;
    waveNumEl.textContent = wave;
    pointsNumEl.textContent = player.points;
}

function updateWeaponHud() {
    const gun = WEAPONS[currentGunKey];
    const state = ammoState[currentGunKey];
    ammoDisplay.textContent = state.reloading ? 'RELOADING...' : `${state.clip} / ${state.reserve}`;
    weaponNameEl.textContent = gun.name;
    renderToolbar();
    for (const key of GUN_ORDER) viewmodels[key].visible = key === currentGunKey;
}

function renderToolbar() {
    weaponToolbarEl.innerHTML = '';
    GUN_ORDER.forEach((key, i) => {
        const gun = WEAPONS[key];
        const owned = unlockedGuns.has(key);
        const slot = document.createElement('div');
        slot.className = 'toolbar-slot';
        if (key === currentGunKey) slot.classList.add('selected');
        if (!owned) slot.classList.add('locked');
        slot.innerHTML = `
            <div class="slot-num">${i + 1}</div>
            <div class="slot-name">${gun.name}</div>
            ${owned ? '' : `<div class="slot-cost">${gun.unlockCost} pts</div>`}
        `;
        weaponToolbarEl.appendChild(slot);
    });
}

function flashAmmoPickup() {
    ammoDisplay.classList.remove('pickup-flash');
    void ammoDisplay.offsetWidth;
    ammoDisplay.classList.add('pickup-flash');
    setTimeout(() => ammoDisplay.classList.remove('pickup-flash'), 500);
    playPickupSound();
}

// ---------- Pointer lock + mouse look ----------
const blocker = document.getElementById('blocker');
const canvas = document.getElementById('game-canvas');
let pointerLocked = false;

blocker.addEventListener('click', () => {
    canvas.requestPointerLock();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    if (!ambientAudio.isPlaying) ambientAudio.play();
});
document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === canvas;
    blocker.classList.toggle('hidden', pointerLocked);
});
document.addEventListener('mousemove', (e) => {
    if (!pointerLocked) return;
    const sensitivity = 0.0022;
    player.yaw -= e.movementX * sensitivity;
    player.pitch -= e.movementY * sensitivity;
    player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, player.pitch));
});
let mouseHeld = false;
canvas.addEventListener('mousedown', (e) => {
    if (!pointerLocked) return;
    if (e.button === 0) { mouseHeld = true; fireWeapon(); }
});
window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouseHeld = false;
});

// ---------- Collision helpers ----------
function collidesWithSolids(x, z, radius, feetY = -Infinity) {
    for (const b of buildings) {
        if (b.door) {
            const inDoorway = b.door.axis === 'x'
                ? (x + radius > b.door.lo && x - radius < b.door.hi)
                : (z + radius > b.door.lo && z - radius < b.door.hi);
            if (inDoorway) continue;
        }
        // Check each tier's own box rather than one box spanning the widest (base) tier at
        // the full building height - a stepped skyscraper's upper tiers are narrower, so the
        // terrace ring a lower tier's roof leaves exposed must actually be open space, not
        // solid, once above that tier's own roof height.
        for (const tier of b.tiers) {
            if (feetY >= tier.maxY - 0.15) continue; // high enough to walk over onto this tier's roof
            if (x + radius > tier.minX && x - radius < tier.maxX && z + radius > tier.minZ && z - radius < tier.maxZ) {
                return b;
            }
        }
    }
    for (const c of cars) {
        if (c.exploded) continue;
        if (feetY >= c.maxY - 0.15) continue; // high enough (e.g. jumping) to pass over and land on its roof
        if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) {
            return c;
        }
    }
    return null;
}

function clampToWorldBoundary(x, z) {
    const dist = Math.hypot(x, z);
    if (dist > WORLD_BOUNDARY) {
        const scale = WORLD_BOUNDARY / dist;
        return { x: x * scale, z: z * scale };
    }
    return { x, z };
}

function resolveMovement(pos, dx, dz, radius, feetY = -Infinity) {
    // If already penetrating a solid (e.g. landed inside a building's footprint after
    // falling off its own roof edge, below the roof-height bypass threshold), collision
    // blocking would revert every direction back to the same spot forever - there'd be no
    // way out. Only enforce blocking when starting from a valid, non-penetrating position.
    const alreadyStuck = !!collidesWithSolids(pos.x, pos.z, radius, feetY);

    // Try full move, then slide on each axis independently.
    let nx = pos.x + dx, nz = pos.z;
    if (!alreadyStuck && collidesWithSolids(nx, nz, radius, feetY)) nx = pos.x;
    nz = pos.z + dz;
    if (!alreadyStuck && collidesWithSolids(nx, nz, radius, feetY)) nz = pos.z;
    return clampToWorldBoundary(nx, nz);
}

function carRoofHeightAt(x, z) {
    let h = 0;
    for (const c of cars) {
        if (c.exploded) continue;
        if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) {
            h = Math.max(h, c.maxY);
        }
    }
    return h;
}

// Standing height inside an enterable building's floors/stairs, or on a laddered building's
// roof. Since a single (x,z) can map to several valid heights (one per floor), pick whichever
// candidate is nearest to the entity's current height rather than always the highest one -
// that's what lets someone stand on floor 2 without being snapped down to floor 0.
function structureHeightAt(x, z, currentY) {
    let best = null;
    for (const b of buildings) {
        if (!b.enterable && !b.hasLadder) continue;
        if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;

        const candidates = [];
        // Each ladder run's own top only counts once actually near it - otherwise anyone
        // merely standing at the base would get snapped onto a terrace/roof far above. A
        // stepped skyscraper has one run (and one landing) per tier, so this also covers
        // standing on an intermediate terrace, not just the final roof.
        if (b.hasLadder) {
            for (const seg of b.ladderSegments) {
                if (currentY > seg.topY - 2) candidates.push(seg.topY);
            }
        }
        if (b.enterable) {
            const sw = b.stairwell;
            const inStair = x > sw.minX && x < sw.maxX && z > sw.minZ && z < sw.maxZ;
            const fh = b.floorHeights;
            for (let f = 0; f < fh.length; f++) {
                let c = fh[f];
                if (inStair && f < fh.length - 1) {
                    const t = Math.min(1, Math.max(0, (z - sw.lo) / (sw.hi - sw.lo)));
                    c = fh[f] + t * (fh[f + 1] - fh[f]);
                }
                candidates.push(c);
            }
        }
        for (const c of candidates) {
            const dist = Math.abs(c - currentY);
            if (!best || dist < best.dist) best = { height: c, dist };
        }
    }
    return best ? best.height : null;
}

function findNearbyLadder(x, z) {
    for (const b of buildings) {
        if (!b.hasLadder) continue;
        for (const l of b.ladderSegments) {
            let d;
            if (l.axis === 'x') {
                d = Math.hypot(Math.max(0, Math.abs(x - l.x) - 0.6), Math.abs(z - l.z));
            } else {
                d = Math.hypot(Math.abs(x - l.x), Math.max(0, Math.abs(z - l.z) - 0.6));
            }
            if (d < 0.8) return l;
        }
    }
    return null;
}

// ---------- Weapons ----------
// reloadTime is modeled after roughly how long each reload takes in real life:
// pistol/SMG/rifle = single magazine swap (~1.5-2.5s), shotgun = shells loaded one at a
// time (much slower), sniper = precision magazine handling, rocket = manually breach-loading
// a single rocket (slowest by far). Keep this in mind when adding the flamethrower (Phase 2) -
// swapping a fuel tank should also be slow, not a quick magazine-style reload.
const WEAPONS = {
    pistol: { name: 'Pistol', damage: 22, headshotMult: 2.5, fireRate: 350, clipSize: 12, reserve: 96, spread: 0.004, pellets: 1, hitscan: true, reloadTime: 1600 },
    smg: { name: 'SMG', damage: 12, headshotMult: 2.0, fireRate: 100, clipSize: 30, reserve: 180, spread: 0.02, pellets: 1, hitscan: true, continuous: true, reloadTime: 1900, unlockCost: 50 },
    shotgun: { name: 'Shotgun', damage: 14, headshotMult: 1.5, fireRate: 800, clipSize: 6, reserve: 48, spread: 0.09, pellets: 8, hitscan: true, reloadTime: 3500, unlockCost: 100 },
    rifle: { name: 'Assault Rifle', damage: 26, headshotMult: 2.2, fireRate: 150, clipSize: 25, reserve: 150, spread: 0.01, pellets: 1, hitscan: true, continuous: true, reloadTime: 2400, unlockCost: 150 },
    sniper: { name: 'Sniper Rifle', damage: 95, headshotMult: 3.0, fireRate: 1200, clipSize: 5, reserve: 30, spread: 0.001, pellets: 1, hitscan: true, reloadTime: 3000, unlockCost: 250 },
    rocket: { name: 'Rocket Launcher', damage: 140, headshotMult: 1.0, fireRate: 1800, clipSize: 1, reserve: 8, spread: 0.002, pellets: 1, hitscan: false, splashRadius: 6, reloadTime: 6000, unlockCost: 400 },
    flamethrower: { name: 'Flamethrower', damage: 6, headshotMult: 1.0, fireRate: 40, clipSize: 120, reserve: 240, spread: 0.05, pellets: 1, hitscan: true, range: 8, continuous: true, flame: true, burnDps: 5, burnDuration: 3000, reloadTime: 5000, unlockCost: 550 },
};
const GUN_ORDER = ['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'rocket', 'flamethrower'];
const unlockedGuns = new Set(['pistol']);
let currentGunKey = 'pistol';
const ammoState = {};
for (const key of GUN_ORDER) ammoState[key] = { clip: WEAPONS[key].clipSize, reserve: WEAPONS[key].reserve, reloading: false };

// ---------- First-person weapon viewmodels ----------
// Flamethrower's own procedural parts - a scavenged/military-surplus palette (brass nozzle,
// olive-drab tank, warning-red gauge) instead of flat gunmetal grey like everything else.
const gunMetalMat = new THREE.MeshStandardMaterial({ color: 0x9c7a3e, roughness: 0.4, metalness: 0.7 });
const gunDarkMat = new THREE.MeshStandardMaterial({ color: 0x3a3d28, roughness: 0.6, metalness: 0.3 });
const gunAccentMat = new THREE.MeshStandardMaterial({ color: 0xaa3311, roughness: 0.3, metalness: 0.4 });
const gunGripMat = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.95, metalness: 0.1 });

// Each real-model gun previously got the exact same flat gunmetal-grey tint, making them hard
// to tell apart at a glance. Distinct, roughly real-world-plausible finishes per weapon instead.
const GUN_TINT = {
    pistol: { color: 0x1a1a1c, roughness: 0.45, metalness: 0.6 }, // polished matte black
    smg: { color: 0x33372f, roughness: 0.55, metalness: 0.4 }, // parkerized dark olive-grey
    shotgun: { color: 0x3c2c1a, roughness: 0.75, metalness: 0.15 }, // worn walnut/brown furniture
    rifle: { color: 0x4a4a30, roughness: 0.6, metalness: 0.3 }, // desert/olive drab
    sniper: { color: 0x22252b, roughness: 0.3, metalness: 0.65 }, // sleek tactical blue-black
    rocket: { color: 0x33401f, roughness: 0.75, metalness: 0.2 }, // matte military green
};

const VIEWMODEL_ANCHOR = new THREE.Vector3(0.32, -0.3, -0.55);
// Hand-picked per gun (see buildModelViewmodel for why) rather than one shared target.
// Pistol was tuned down further than its raw length would suggest: the Kenney pistol model
// is stubby/wide rather than long, so normalizing its longest dimension to a "reasonable"
// length still left it visually bulky in the bottom-right corner of the screen, crowding the
// ammo counter/grenade line/toolbar. Shrinking the target reins in that footprint.
const GUN_TARGET_LENGTH = { pistol: 0.4, smg: 0.62, shotgun: 0.62, rifle: 0.68, sniper: 0.72, rocket: 0.6 };

function buildViewmodel(key) {
    if (key === 'flamethrower') return buildFlamethrowerViewmodel();
    return buildModelViewmodel(key);
}

// Real CC0 model (Kenney Blaster Kit), dark-tinted to match our gunmetal look instead of the
// pack's bright toy colors. The pack ships magazines as a separate named "magazine" mesh
// inside most models, which lines up neatly with the drop/insert reload animation.
function buildModelViewmodel(key) {
    const template = gunModelTemplates[key];
    const tint = GUN_TINT[key];
    const g = template.clone(true);
    g.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const cloned = mats.map((m) => {
            const c = m.clone();
            c.color.setHex(tint.color);
            // The pack's base color comes entirely from a shared "colormap.png" palette texture
            // (m.color itself is plain white) - one of its swatches is a bright violet, and this
            // model's UVs land on it. Multiplying our tint color over that texture only darkened
            // the purple rather than removing it, which is what actually caused the purple/violet
            // cast (not metalness picking up sky/ambient color). Dropping the map entirely lets
            // the flat tint color be the whole story, giving each gun its own clean finish.
            c.map = null;
            c.roughness = tint.roughness;
            c.metalness = tint.metalness;
            return c;
        });
        child.material = Array.isArray(child.material) ? cloned : cloned[0];
    });

    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    // Normalizing every gun to the same "longest dimension" looked wrong in practice: these
    // models share a consistent width/height but their modeled lengths don't track real-world
    // gun proportions (the shotgun model is actually shorter than the pistol, for example),
    // so a uniform target makes some guns balloon or shrink to compensate. Target lengths are
    // hand-picked instead, reflecting how each should actually read in an FPS viewmodel.
    const scale = GUN_TARGET_LENGTH[key] / Math.max(size.x, size.y, size.z);
    g.scale.setScalar(scale);

    const scaledBox = new THREE.Box3().setFromObject(g);
    const center = scaledBox.getCenter(new THREE.Vector3());
    g.position.set(VIEWMODEL_ANCHOR.x - center.x, VIEWMODEL_ANCHOR.y - center.y, VIEWMODEL_ANCHOR.z - center.z);
    g.rotation.y = Math.PI; // model muzzle faces its local +Z; camera forward is -Z

    const magazine = g.getObjectByName('magazine') || null;
    if (magazine) magazine.userData.baseY = magazine.position.y;

    g.userData.baseY = g.position.y;
    g.userData.magazine = magazine;
    g.visible = false;
    camera.add(g);
    return g;
}

// No flamethrower shape exists in the source pack, so it keeps its original detailed
// procedural build (fuel tank, hose, nozzle, pilot light) rather than forcing a mismatched
// substitute onto it.
function buildFlamethrowerViewmodel() {
    const g = new THREE.Group();
    const box = (w, h, d, mat, x, y, z, rotX = 0) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(x, y, z);
        m.rotation.x = rotX;
        g.add(m);
        return m;
    };
    const cyl = (r1, r2, len, mat, x, y, z, rotX = Math.PI / 2, rotZ = 0) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 10), mat);
        m.position.set(x, y, z);
        m.rotation.x = rotX;
        m.rotation.z = rotZ;
        g.add(m);
        return m;
    };
    const ring = (r, tube, mat, x, y, z, arc = Math.PI * 2, rotX = 0) => {
        const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 12, arc), mat);
        m.position.set(x, y, z);
        m.rotation.x = rotX;
        g.add(m);
        return m;
    };

    cyl(0.1, 0.1, 0.4, gunMetalMat, 0.16, -0.05, 0.08, Math.PI / 2.3);
    ring(0.1, 0.012, gunDarkMat, 0.16, -0.19, 0.08, Math.PI * 2, Math.PI / 2.3); // tank strap
    ring(0.1, 0.012, gunDarkMat, 0.16, 0.09, 0.08, Math.PI * 2, Math.PI / 2.3); // tank strap
    cyl(0.03, 0.03, 0.04, gunAccentMat, 0.16, 0.16, -0.06); // fuel gauge
    cyl(0.025, 0.03, 0.4, gunDarkMat, 0, 0, -0.2);
    box(0.03, 0.03, 0.15, gunMetalMat, 0.09, -0.05, -0.05); // connecting hose
    box(0.08, 0.1, 0.22, gunDarkMat, 0, -0.03, 0.1);
    box(0.05, 0.09, 0.05, gunGripMat, 0, -0.13, 0.14); // grip
    ring(0.03, 0.006, gunMetalMat, 0, -0.08, 0.1, Math.PI); // trigger guard
    const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), new THREE.MeshStandardMaterial({ color: 0xff8800, emissive: 0xff5500, emissiveIntensity: 1 }));
    pilot.position.set(0, 0.02, -0.38);
    g.add(pilot);

    g.position.copy(VIEWMODEL_ANCHOR);
    g.rotation.y = 0.05;
    g.userData.baseY = g.position.y;
    g.userData.magazine = null;
    g.visible = false;
    camera.add(g);
    return g;
}

const viewmodels = {};
for (const key of GUN_ORDER) viewmodels[key] = buildViewmodel(key);
viewmodels[currentGunKey].visible = true;

let lastShotTime = 0;
let lastMeleeTime = 0;
const MELEE_COOLDOWN = 550;

function onKeyDown(e) {
    if (!player.alive) return;
    if (e.code === 'KeyR') startReload();
    if (e.code === 'KeyF') meleeAttack();
    if (e.code === 'KeyG') throwGrenade();
    const numMatch = e.code.match(/^Digit([1-7])$/);
    if (numMatch) {
        const idx = parseInt(numMatch[1], 10) - 1;
        const key = GUN_ORDER[idx];
        if (key && unlockedGuns.has(key)) {
            currentGunKey = key;
            updateWeaponHud();
        }
    }
}

let reloadStartTime = 0;
let reloadDuration = 0;

function startReload() {
    const gun = WEAPONS[currentGunKey];
    const state = ammoState[currentGunKey];
    if (state.reloading) return;
    if (state.clip >= gun.clipSize || state.reserve <= 0) return;
    state.reloading = true;
    reloadStartTime = performance.now();
    reloadDuration = gun.reloadTime;
    updateWeaponHud();
    setTimeout(() => {
        const needed = gun.clipSize - state.clip;
        const take = Math.min(needed, state.reserve);
        state.clip += take;
        state.reserve -= take;
        state.reloading = false;
        updateWeaponHud();
    }, gun.reloadTime);
}

const raycaster = new THREE.Raycaster();

function fireWeapon() {
    const state = ammoState[currentGunKey];
    if (!player.alive || state.reloading) return;
    const now = performance.now();
    const gun = WEAPONS[currentGunKey];
    if (now - lastShotTime < gun.fireRate) return;
    if (state.clip <= 0) {
        startReload();
        return;
    }
    lastShotTime = now;
    state.clip--;
    updateWeaponHud();

    if (gun.hitscan) {
        for (let p = 0; p < gun.pellets; p++) {
            shootRay(gun);
        }
        if (gun.flame) spawnFlameBurst();
    } else {
        shootRocket(gun);
    }
    triggerMuzzleFlash();
    playGunshot();
}

const forwardVec = new THREE.Vector3();
function getViewDirection(spread) {
    forwardVec.set(0, 0, -1);
    const euler = new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ');
    forwardVec.applyEuler(euler);
    if (spread > 0) {
        forwardVec.x += (Math.random() - 0.5) * spread;
        forwardVec.y += (Math.random() - 0.5) * spread;
        forwardVec.z += (Math.random() - 0.5) * spread;
        forwardVec.normalize();
    }
    return forwardVec.clone();
}

function shootRay(gun) {
    const origin = camera.position.clone();
    const dir = getViewDirection(gun.spread);
    raycaster.set(origin, dir);
    const maxRange = gun.range || 200;
    raycaster.far = maxRange;

    let closest = null; // { distance, type, zombie, isHead }
    for (const b of buildings) {
        const box = new THREE.Box3(
            new THREE.Vector3(b.minX, b.minY, b.minZ),
            new THREE.Vector3(b.maxX, b.maxY, b.maxZ)
        );
        const hit = raycaster.ray.intersectBox(box, new THREE.Vector3());
        if (hit) {
            const d = origin.distanceTo(hit);
            if (!closest || d < closest.distance) closest = { distance: d, type: 'solid' };
        }
    }
    for (const c of cars) {
        if (c.exploded) continue;
        const box = new THREE.Box3(
            new THREE.Vector3(c.minX, c.minY, c.minZ),
            new THREE.Vector3(c.maxX, c.maxY, c.maxZ)
        );
        const hit = raycaster.ray.intersectBox(box, new THREE.Vector3());
        if (hit) {
            const d = origin.distanceTo(hit);
            if (!closest || d < closest.distance) closest = { distance: d, type: 'car', car: c };
        }
    }
    for (const z of zombies) {
        if (!z.alive) continue;
        const headCenter = new THREE.Vector3(z.pos.x, z.pos.y + z.headY, z.pos.z);
        const bodyCenter = new THREE.Vector3(z.pos.x, z.pos.y + z.bodyY, z.pos.z);
        const headHit = raycaster.ray.distanceSqToPoint(headCenter);
        const bodyHit = raycaster.ray.distanceSqToPoint(bodyCenter);
        if (headHit < z.headRadius * z.headRadius && origin.distanceTo(headCenter) <= maxRange) {
            const d = origin.distanceTo(headCenter);
            if (!closest || d < closest.distance) closest = { distance: d, type: 'zombie', zombie: z, isHead: true };
        } else if (bodyHit < z.bodyRadius * z.bodyRadius && origin.distanceTo(bodyCenter) <= maxRange) {
            const d = origin.distanceTo(bodyCenter);
            if (!closest || d < closest.distance) closest = { distance: d, type: 'zombie', zombie: z, isHead: false };
        }
    }

    if (closest && closest.type === 'zombie') {
        const dmg = closest.isHead ? gun.damage * gun.headshotMult : gun.damage;
        damageZombie(closest.zombie, dmg, closest.isHead);
        showHitMarker();
        if (gun.burnDps) {
            closest.zombie.burnUntil = performance.now() + gun.burnDuration;
            closest.zombie.burnDps = gun.burnDps;
        }
    } else if (closest && closest.type === 'car') {
        damageCar(closest.car, gun.damage);
    }
}

const rockets = [];
function shootRocket(gun) {
    const origin = camera.position.clone();
    const dir = getViewDirection(gun.spread);
    const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0x552200 })
    );
    mesh.position.copy(origin);
    scene.add(mesh);
    rockets.push({ mesh, pos: origin.clone(), dir, speed: 40, damage: gun.damage, splashRadius: gun.splashRadius, traveled: 0 });
}

function explodeAt(pos, damage, radius) {
    const flash = new THREE.PointLight(0xff6600, 5, radius * 2);
    flash.position.copy(pos);
    scene.add(flash);
    setTimeout(() => scene.remove(flash), 150);
    triggerScreenShake(0.4);
    playExplosionAt(pos);

    for (const z of zombies) {
        if (!z.alive) continue;
        const d = pos.distanceTo(z.pos);
        if (d < radius) {
            const falloff = 1 - d / radius;
            damageZombie(z, damage * falloff, false);
        }
    }
    for (const c of cars) {
        if (c.exploded) continue;
        const cPos = new THREE.Vector3((c.minX + c.maxX) / 2, 0.5, (c.minZ + c.maxZ) / 2);
        if (pos.distanceTo(cPos) < radius) damageCar(c, 999);
    }
    if (pos.distanceTo(camera.position) < radius) {
        const falloff = 1 - pos.distanceTo(camera.position) / radius;
        damagePlayer(damage * falloff * 0.5);
    }
}

// ---------- Flamethrower particle stream ----------
// A soft radial-gradient sprite (white-hot core fading through orange to transparent) reused
// for every particle, tinted per-particle via material.color so a single texture can still
// read as "fire" across its whole white->orange->smoky-red lifetime.
function createFlameTexture() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,200,80,0.9)');
    grad.addColorStop(0.7, 'rgba(255,90,20,0.45)');
    grad.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
}
const flameTexture = createFlameTexture();
const flameParticles = [];
// Roughly where the flamethrower's nozzle sits in camera-local space (same neighborhood as
// the shared muzzleFlashLight offset below) - converted to world space at spawn time so the
// stream visibly comes from the gun instead of the camera's eye point.
const flameMuzzleOffset = new THREE.Vector3(0.32, -0.14, -1.1);

function spawnFlameBurst() {
    const origin = camera.localToWorld(flameMuzzleOffset.clone());
    // Deliberately wider than the thin hitscan ray used for damage - a flamethrower reads as
    // a spraying cone, even though only the ray's center actually registers hits.
    const baseDir = getViewDirection(0.11);
    for (let i = 0; i < 3; i++) {
        const dir = baseDir.clone();
        dir.x += (Math.random() - 0.5) * 0.18;
        dir.y += (Math.random() - 0.5) * 0.18;
        dir.z += (Math.random() - 0.5) * 0.18;
        dir.normalize();

        const mat = new THREE.SpriteMaterial({
            map: flameTexture,
            color: 0xffdd88,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        const sprite = new THREE.Sprite(mat);
        sprite.position.copy(origin);
        const baseScale = 0.22 + Math.random() * 0.15;
        sprite.scale.set(baseScale, baseScale, 1);
        scene.add(sprite);

        flameParticles.push({
            sprite,
            velocity: dir.multiplyScalar(9 + Math.random() * 5),
            age: 0,
            maxLife: 0.28 + Math.random() * 0.16,
            baseScale,
        });
    }
}

function updateFlameParticles(dt) {
    for (let i = flameParticles.length - 1; i >= 0; i--) {
        const p = flameParticles[i];
        p.age += dt;
        const t = p.age / p.maxLife;
        if (t >= 1) {
            scene.remove(p.sprite);
            p.sprite.material.dispose();
            flameParticles.splice(i, 1);
            continue;
        }
        p.sprite.position.addScaledVector(p.velocity, dt);
        p.velocity.y += dt * 1.2; // gentle heat-rise
        p.velocity.multiplyScalar(1 - Math.min(1, dt * 1.5)); // drag as it billows outward
        const scale = p.baseScale * (1 + t * 0.8);
        p.sprite.scale.set(scale, scale, 1);
        p.sprite.material.opacity = 1 - t;
        if (t < 0.4) p.sprite.material.color.setHex(0xffdd88);
        else if (t < 0.75) p.sprite.material.color.setHex(0xff6a1a);
        else p.sprite.material.color.setHex(0x552a1a);
    }
}

function damageCar(car, amount) {
    if (car.exploded) return;
    car.health -= amount;
    if (car.health <= 0) {
        car.exploded = true;
        const cPos = new THREE.Vector3((car.minX + car.maxX) / 2, 0.5, (car.minZ + car.maxZ) / 2);
        explodeAt(cPos, 80, 8);
        // Car models are cloned from shared templates (geometry/material reused across every
        // instance of that model) - disposeObject3D() skips anything in protectedResources so
        // blowing up one car doesn't corrupt every other car of the same model.
        disposeObject3D(car.mesh);
    }
}

function meleeAttack() {
    if (!player.alive) return;
    const now = performance.now();
    if (now - lastMeleeTime < MELEE_COOLDOWN) return;
    lastMeleeTime = now;
    const dir = getViewDirection(0);
    const meleeRange = 2.2;
    for (const z of zombies) {
        if (!z.alive) continue;
        const bodyCenter = new THREE.Vector3(z.pos.x, z.pos.y + z.bodyY, z.pos.z);
        const toZombie = bodyCenter.sub(camera.position);
        const dist = toZombie.length();
        if (dist < meleeRange) {
            const angle = toZombie.normalize().angleTo(dir);
            if (angle < 0.6) {
                damageZombie(z, 35, false);
                showHitMarker();
                playThumpAt(z.mesh); // same impact thump zombies use when they melee the player
                break;
            }
        }
    }
}

// ---------- Grenades ----------
const grenadeDisplay = document.getElementById('grenade-display');
const GRENADE_FUSE_MS = 2200;
const GRENADE_DAMAGE = 110;
const GRENADE_RADIUS = 5;
const grenadesInFlight = [];

function updateGrenadeHud() {
    grenadeDisplay.textContent = `Grenades: ${player.grenades}`;
}

function throwGrenade() {
    if (!player.alive || player.grenades <= 0) return;
    player.grenades--;
    updateGrenadeHud();

    const origin = camera.position.clone();
    const dir = getViewDirection(0);
    dir.y += 0.35;
    dir.normalize();
    const vel = dir.multiplyScalar(15);

    const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x2f3a1f, roughness: 0.7, metalness: 0.3 })
    );
    mesh.position.copy(origin);
    scene.add(mesh);

    grenadesInFlight.push({ mesh, pos: mesh.position, vel, spawnTime: performance.now() });
}

function updateGrenades(dt) {
    const now = performance.now();
    for (let i = grenadesInFlight.length - 1; i >= 0; i--) {
        const gr = grenadesInFlight[i];

        if (now - gr.spawnTime > GRENADE_FUSE_MS) {
            explodeAt(gr.pos, GRENADE_DAMAGE, GRENADE_RADIUS);
            scene.remove(gr.mesh);
            grenadesInFlight.splice(i, 1);
            continue;
        }

        gr.vel.y -= 18 * dt;
        const nextX = gr.pos.x + gr.vel.x * dt;
        const nextZ = gr.pos.z + gr.vel.z * dt;
        const nextY = gr.pos.y + gr.vel.y * dt;

        if (collidesWithSolids(nextX, nextZ, 0.11)) {
            gr.vel.x *= -0.4;
            gr.vel.z *= -0.4;
        } else {
            gr.pos.x = nextX;
            gr.pos.z = nextZ;
        }

        const groundH = Math.max(terrainHeightAt(gr.pos.x, gr.pos.z), carRoofHeightAt(gr.pos.x, gr.pos.z));
        if (nextY <= groundH + 0.11) {
            gr.pos.y = groundH + 0.11;
            gr.vel.y = -gr.vel.y * 0.4;
            gr.vel.x *= 0.7;
            gr.vel.z *= 0.7;
        } else {
            gr.pos.y = nextY;
        }

        gr.mesh.rotation.x += dt * 9;
        gr.mesh.rotation.z += dt * 6;
    }
}

// ---------- Zombies ----------
const ZOMBIE_TYPES = {
    regular: { color: 0x4c7a4c, speed: 2.2, health: 60, damage: 8, radius: 0.4, scoreValue: 10, ranged: false },
    runner: { color: 0x8a8a2c, speed: 4.2, health: 35, damage: 6, radius: 0.35, scoreValue: 15, ranged: false },
    brute: { color: 0x5a3a2a, speed: 1.3, health: 220, damage: 22, radius: 0.6, scoreValue: 30, ranged: false, scale: 1.6 },
    gunner: { color: 0x555577, speed: 1.8, health: 50, damage: 5, radius: 0.4, scoreValue: 20, ranged: true, range: 18, fireRate: 1500 },
    boss: { color: 0x6b1a1a, speed: 1.6, health: 3500, damage: 40, radius: 1.3, scoreValue: 1000, ranged: false, scale: 3.2 },
};

const zombies = [];
let spawnPoints = [];
function computeSpawnPoints() {
    spawnPoints = [];
    const n = 12;
    const r = CITY_HALF + 6;
    for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2;
        spawnPoints.push(new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
    }
}

generateCity();

function spawnZombie(typeKey) {
    const type = ZOMBIE_TYPES[typeKey];
    const spawn = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];
    const scale = type.scale || 1;

    // Per-instance color jitter so zombies of the same type aren't identical blobs
    const hsl = {};
    new THREE.Color(type.color).getHSL(hsl);
    const skinTint = new THREE.Color().setHSL(
        (hsl.h + (Math.random() - 0.5) * 0.05 + 1) % 1,
        Math.max(0, Math.min(1, hsl.s + (Math.random() - 0.5) * 0.15)),
        Math.max(0.15, Math.min(0.65, hsl.l + (Math.random() - 0.5) * 0.15))
    );
    const skinMat = new THREE.MeshStandardMaterial({ color: skinTint, map: zombieGrimeTex, roughness: 0.95 });
    const clothMat = new THREE.MeshStandardMaterial({
        color: skinTint.clone().multiplyScalar(0.55), map: zombieGrimeTex, roughness: 1.0,
    });

    const group = new THREE.Group();

    // Hunched-forward torso for a shambling stance
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28 * scale, 0.6 * scale, 4, 8), clothMat);
    torso.position.set(0, 1.15 * scale, 0.03 * scale);
    torso.rotation.x = 0.2;
    torso.castShadow = true;

    const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.3 * scale, 0.15 * scale, 4, 8), clothMat);
    hips.position.y = 0.75 * scale;
    hips.castShadow = true;

    const legGeo = new THREE.CapsuleGeometry(0.13 * scale, 0.7 * scale, 4, 6);
    const legL = new THREE.Mesh(legGeo, skinMat);
    legL.position.set(-0.14 * scale, 0.4 * scale, 0);
    legL.castShadow = true;
    const legR = new THREE.Mesh(legGeo, skinMat);
    legR.position.set(0.14 * scale, 0.4 * scale, 0);
    legR.castShadow = true;

    const armGeo = new THREE.CapsuleGeometry(0.09 * scale, 0.6 * scale, 4, 6);
    const armSwing = Math.random() * 0.3;
    const armL = new THREE.Mesh(armGeo, skinMat);
    armL.position.set(-0.4 * scale, 1.25 * scale, 0.12 * scale);
    armL.rotation.set(-0.9 - armSwing, 0, -0.25);
    armL.castShadow = true;
    const armR = new THREE.Mesh(armGeo, skinMat);
    armR.position.set(0.4 * scale, 1.25 * scale, 0.12 * scale);
    armR.rotation.set(-0.9 - armSwing, 0, 0.25);
    armR.castShadow = true;

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22 * scale, 10, 8), skinMat);
    head.position.set(0, 1.6 * scale, 0.08 * scale);
    head.rotation.x = 0.15;
    head.castShadow = true;

    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0x660000, emissiveIntensity: 0.8 });
    const eyeGeo = new THREE.SphereGeometry(0.035 * scale, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.08 * scale, 1.63 * scale, 0.26 * scale);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.08 * scale, 1.63 * scale, 0.26 * scale);

    const mouth = new THREE.Mesh(
        new THREE.BoxGeometry(0.12 * scale, 0.05 * scale, 0.05 * scale),
        new THREE.MeshStandardMaterial({ color: 0x1a0505 })
    );
    mouth.position.set(0, 1.52 * scale, 0.27 * scale);

    group.add(torso, hips, legL, legR, armL, armR, head, eyeL, eyeR, mouth);

    if (type.ranged) {
        const gun = new THREE.Mesh(
            new THREE.BoxGeometry(0.09 * scale, 0.09 * scale, 0.5 * scale),
            new THREE.MeshStandardMaterial({ color: 0x1c1c1c })
        );
        gun.position.set(0.45 * scale, 1.05 * scale, 0.45 * scale);
        gun.rotation.x = -0.3;
        group.add(gun);
    }

    group.position.copy(spawn);
    scene.add(group);

    const healthMul = 1 + Math.floor((wave - 1) / 3) * 0.15;
    zombies.push({
        type: typeKey,
        mesh: group,
        pos: group.position,
        health: type.health * healthMul,
        maxHealth: type.health * healthMul,
        speed: type.speed,
        damage: type.damage,
        bodyRadius: 0.45 * scale,
        headRadius: 0.28 * scale,
        bodyY: 0.9 * scale,
        headY: 1.65 * scale,
        alive: true,
        lastAttack: 0,
        lastRangedShot: 0,
        scoreValue: type.scoreValue,
        ranged: type.ranged,
        range: type.range,
        fireRate: type.fireRate,
        scale,
        limbs: {
            legL, legR, armL, armR, torso,
            armBaseX: -0.9 - armSwing,
            torsoBaseY: 1.15 * scale,
        },
        animOffset: Math.random() * Math.PI * 2,
        skinMat, clothMat,
        burnUntil: 0,
        burnDps: 0,
        nextGrowlTime: performance.now() + Math.random() * 6000,
    });
}

function damageZombie(z, amount, isHead) {
    if (!z.alive) return;
    z.health -= amount;
    spawnDamageNumber(z.pos, Math.round(amount), isHead);
    if (z.health <= 0) killZombie(z);
}

function killZombie(z) {
    z.alive = false;
    player.points += z.scoreValue;
    scene.remove(z.mesh);
    z.mesh.traverse((obj) => {
        if (obj.material) obj.material.dispose?.();
        if (obj.geometry) obj.geometry.dispose?.();
    });
    updateTopHud();
}

// Removes dead zombies from the live array once per frame so it doesn't grow unbounded
// across infinite waves. Run after all per-frame systems that read `zombies` for the tick
// (shootRay, explodeAt, updateZombies) have already had a chance to see them marked dead.
function pruneDeadZombies() {
    for (let i = zombies.length - 1; i >= 0; i--) {
        if (!zombies[i].alive) zombies.splice(i, 1);
    }
}

function damagePlayer(amount) {
    if (!player.alive) return;
    player.health -= amount;
    triggerScreenShake(0.2);
    playHurtSound();
    if (player.health <= 0) {
        player.health = 0;
        killPlayer();
    }
    updateTopHud();
}

function killPlayer() {
    player.alive = false;
    document.exitPointerLock();
    document.getElementById('final-stats').textContent = `Wave reached: ${wave} — Score: ${player.points}`;
    document.getElementById('game-over').classList.remove('hidden');
}

document.getElementById('restart-btn').addEventListener('click', () => window.location.reload());

const losRaycaster = new THREE.Raycaster();
// Reusable occlusion check (same building/car raycast approach as the player's shootRay)
// so ranged attacks (e.g. Gunner zombies) can't hit through solid geometry.
function hasLineOfSight(fromPos, toPos) {
    const dir = toPos.clone().sub(fromPos);
    const dist = dir.length();
    if (dist < 1e-4) return true;
    dir.normalize();
    losRaycaster.set(fromPos, dir);
    losRaycaster.far = dist;
    for (const b of buildings) {
        const box = new THREE.Box3(
            new THREE.Vector3(b.minX, b.minY, b.minZ),
            new THREE.Vector3(b.maxX, b.maxY, b.maxZ)
        );
        const hit = losRaycaster.ray.intersectBox(box, new THREE.Vector3());
        if (hit && fromPos.distanceTo(hit) < dist) return false;
    }
    for (const c of cars) {
        if (c.exploded) continue;
        const box = new THREE.Box3(
            new THREE.Vector3(c.minX, c.minY, c.minZ),
            new THREE.Vector3(c.maxX, c.maxY, c.maxZ)
        );
        const hit = losRaycaster.ray.intersectBox(box, new THREE.Vector3());
        if (hit && fromPos.distanceTo(hit) < dist) return false;
    }
    return true;
}

// Per-type building-climbing capability: 'both' = exterior ladders + interior stairs,
// 'interior' = interior stairs only (too bulky/busy for a ladder), 'none' = never climbs.
const ZOMBIE_CLIMB_MODE = { regular: 'both', runner: 'both', brute: 'interior', gunner: 'interior', boss: 'none' };

function getPlayerSupportBuilding() {
    if (player.pos.y < 1.8) return null; // not meaningfully elevated - nothing to climb toward
    for (const b of buildings) {
        if (!b.enterable && !b.hasLadder) continue;
        if (player.pos.x < b.minX - 1 || player.pos.x > b.maxX + 1 ||
            player.pos.z < b.minZ - 1 || player.pos.z > b.maxZ + 1) continue;
        return b;
    }
    return null;
}

function updateZombies(dt) {
    const playerSupportBuilding = getPlayerSupportBuilding();

    for (const z of zombies) {
        if (!z.alive) continue;

        const burning = performance.now() < z.burnUntil;
        if (burning) {
            damageZombie(z, z.burnDps * dt, false);
            z.skinMat.emissive.setHex(0xff5500);
            z.skinMat.emissiveIntensity = 0.7;
            z.clothMat.emissive.setHex(0xff3300);
            z.clothMat.emissiveIntensity = 0.5;
            if (!z.alive) continue;
        } else if (z.skinMat.emissiveIntensity) {
            z.skinMat.emissiveIntensity = 0;
            z.clothMat.emissiveIntensity = 0;
        }

        if (z.type === 'boss' && !z.enraged && z.health <= z.maxHealth * 0.5) {
            z.enraged = true;
            z.speed *= 1.5;
            z.damage = Math.round(z.damage * 1.3);
            z.skinMat.emissive.setHex(0x660000);
            z.skinMat.emissiveIntensity = 0.3;
            showBanner('THE ABOMINATION IS ENRAGED', 2200);
            triggerScreenShake(0.5);
        }

        if (performance.now() > z.nextGrowlTime) {
            z.nextGrowlTime = performance.now() + 4000 + Math.random() * 6000;
            const distToPlayer = player.pos.distanceTo(z.pos);
            if (distToPlayer < 40) playGrowlAt(z.mesh);
        }

        // If the player is up on a building the zombie is capable of climbing, head for the
        // ladder/stairwell entry point and ascend, instead of the normal ground-level chase.
        const climbMode = ZOMBIE_CLIMB_MODE[z.type];
        let climbEntry = null;
        const climbingOnCooldown = z.climbGiveUpUntil && performance.now() < z.climbGiveUpUntil;
        if (climbMode !== 'none' && playerSupportBuilding && !climbingOnCooldown) {
            const b = playerSupportBuilding;
            if (climbMode === 'both' && b.hasLadder) {
                // A stepped skyscraper has one ladder run per tier, each terminating at that
                // tier's own terrace instead of continuing through empty air. Target whichever
                // run hasn't been fully climbed yet - once its top is reached this naturally
                // advances to the next (inset) tier's run on the next frame.
                const l = b.ladderSegments.find((seg) => z.pos.y < seg.topY - 0.2) || b.ladderSegments[b.ladderSegments.length - 1];
                // The ladder point itself sits exactly on the solid wall - offset the steering
                // target outward so it's an actually-reachable point just outside that wall.
                const offset = 0.9;
                let ex = l.x, ez = l.z;
                if (l.axis === 'x') {
                    ez = l.z < (b.minZ + b.maxZ) / 2 ? l.z - offset : l.z + offset;
                } else {
                    ex = l.x < (b.minX + b.maxX) / 2 ? l.x - offset : l.x + offset;
                }
                climbEntry = { x: ex, z: ez, topY: l.topY };
            } else if (b.enterable) {
                climbEntry = {
                    x: (b.stairwell.minX + b.stairwell.maxX) / 2,
                    z: (b.stairwell.minZ + b.stairwell.maxZ) / 2,
                    topY: b.maxY,
                };
            }
        }
        const isClimbing = climbEntry && z.pos.y < climbEntry.topY - 0.2;

        if (isClimbing) {
            const dxE = climbEntry.x - z.pos.x, dzE = climbEntry.z - z.pos.z;
            const distToEntry = Math.hypot(dxE, dzE);
            if (distToEntry > 1.0) {
                // Simple stuck-detection: if a neighboring obstacle is blocking the direct
                // line to the entry point and progress stalls, blend in a perpendicular
                // sidestep to route around it (no real pathfinding, but avoids getting
                // permanently wedged against a building that isn't even the climb target).
                if (z.lastEntryDist !== undefined && distToEntry > z.lastEntryDist - 0.02) {
                    z.climbStuckTime = (z.climbStuckTime || 0) + dt;
                } else {
                    z.climbStuckTime = 0;
                }
                z.lastEntryDist = distToEntry;

                // Truly stuck for too long (sidestep alone can't solve it) - give up on
                // climbing for a while and fall back to normal ground chase instead of
                // freezing uselessly against an obstacle forever.
                if (z.climbStuckTime > 6) {
                    z.climbGiveUpUntil = performance.now() + 5000;
                    z.climbStuckTime = 0;
                    z.lastEntryDist = undefined;
                }

                let dirX = dxE, dirZ = dzE;
                if (z.climbStuckTime > 1.2) {
                    if (z.stuckSide === undefined) z.stuckSide = Math.random() < 0.5 ? 1 : -1;
                    const perpX = -dzE, perpZ = dxE;
                    dirX = dxE * 0.3 + perpX * z.stuckSide * 0.7;
                    dirZ = dzE * 0.3 + perpZ * z.stuckSide * 0.7;
                } else {
                    z.stuckSide = undefined;
                }
                const moveLen = Math.hypot(dirX, dirZ) || 1;
                const move = { x: (dirX / moveLen) * z.speed * dt, z: (dirZ / moveLen) * z.speed * dt };
                const moved = resolveMovement(z.pos, move.x, move.z, z.bodyRadius, z.pos.y);
                z.pos.x = moved.x; z.pos.z = moved.z;
                // While approaching a not-yet-reached ladder run, stay pinned to whatever
                // terrace/floor is underfoot (e.g. crossing a lower tier's roof toward the next
                // tier's ladder) instead of falling back to street-level terrain height.
                const structureY = structureHeightAt(z.pos.x, z.pos.z, z.pos.y);
                z.pos.y = structureY !== null
                    ? structureY
                    : Math.max(terrainHeightAt(z.pos.x, z.pos.z), carRoofHeightAt(z.pos.x, z.pos.z));
            } else {
                z.pos.y = Math.min(climbEntry.topY, z.pos.y + 1.3 * dt);
            }
            z.mesh.lookAt(climbEntry.x, z.pos.y + z.bodyY, climbEntry.z);
        } else {
            // Horizontal-only vector for steering (zombies don't fly to match player height),
            // but a full 3D distance for range/attack checks so vertical separation matters.
            const toPlayer = new THREE.Vector3(player.pos.x - z.pos.x, 0, player.pos.z - z.pos.z);
            const dist3D = player.pos.distanceTo(z.pos);
            const dist = toPlayer.length();

            if (z.ranged && dist3D < z.range) {
                // Stand off and shoot
                const now = performance.now();
                if (now - z.lastRangedShot > z.fireRate && dist3D > 4) {
                    z.lastRangedShot = now;
                    const eyePos = new THREE.Vector3(z.pos.x, z.pos.y + z.headY, z.pos.z);
                    if (Math.random() < 0.7 && hasLineOfSight(eyePos, camera.position)) damagePlayer(z.damage);
                }
                if (dist3D < z.range * 0.6) {
                    toPlayer.normalize();
                    const back = toPlayer.clone().negate().multiplyScalar(z.speed * dt);
                    const moved = resolveMovement(z.pos, back.x, back.z, z.bodyRadius, z.pos.y);
                    z.pos.x = moved.x; z.pos.z = moved.z;
                }
            } else if (dist3D > 1.4) {
                toPlayer.normalize();
                const move = toPlayer.multiplyScalar(z.speed * dt);
                const moved = resolveMovement(z.pos, move.x, move.z, z.bodyRadius, z.pos.y);
                z.pos.x = moved.x; z.pos.z = moved.z;
            } else {
                const now = performance.now();
                if (now - z.lastAttack > 900) {
                    z.lastAttack = now;
                    damagePlayer(z.damage);
                    playThumpAt(z.mesh);
                }
            }
            const structureY = structureHeightAt(z.pos.x, z.pos.z, z.pos.y);
            z.pos.y = structureY !== null ? structureY : Math.max(terrainHeightAt(z.pos.x, z.pos.z), carRoofHeightAt(z.pos.x, z.pos.z));
            z.mesh.lookAt(player.pos.x, z.pos.y + z.bodyY, player.pos.z);
        }

        // Shambling walk-cycle animation
        const walkPhase = (performance.now() / 1000) * z.speed * 2.5 + z.animOffset;
        const swing = Math.sin(walkPhase) * 0.5;
        const limbs = z.limbs;
        limbs.legL.rotation.x = swing;
        limbs.legR.rotation.x = -swing;
        limbs.armL.rotation.x = limbs.armBaseX + Math.sin(walkPhase + Math.PI) * 0.15;
        limbs.armR.rotation.x = limbs.armBaseX + Math.sin(walkPhase) * 0.15;
        limbs.torso.position.y = limbs.torsoBaseY + Math.abs(Math.sin(walkPhase)) * 0.04 * z.scale;
    }
}

// ---------- Wave manager ----------
const BOSS_INTERVAL = 5;
let wave = 1;
let zombiesToSpawn = 0;
let waveActive = false;
let spawnTimer = 0;
let gamePhase = 'wave'; // 'wave' | 'hideout' | 'boss'
const waveBanner = document.getElementById('wave-banner');

function pickZombieType() {
    const roll = Math.random();
    if (wave < 3) return 'regular';
    if (wave < 6) return roll < 0.7 ? 'regular' : 'runner';
    if (wave < 10) {
        if (roll < 0.5) return 'regular';
        if (roll < 0.75) return 'runner';
        return 'gunner';
    }
    if (roll < 0.4) return 'regular';
    if (roll < 0.65) return 'runner';
    if (roll < 0.85) return 'gunner';
    return 'brute';
}

function startWave() {
    waveActive = true;
    zombiesToSpawn = 4 + wave * 2;
    spawnTimer = 0;
    showBanner(`WAVE ${wave}`, 2000);
    updateTopHud();
}

function showBanner(text, duration) {
    waveBanner.textContent = text;
    waveBanner.classList.remove('hidden');
    waveBanner.style.opacity = '1';
    setTimeout(() => { waveBanner.style.opacity = '0'; }, duration - 400);
    setTimeout(() => waveBanner.classList.add('hidden'), duration);
}

// ---------- Hideouts (pre-boss objective) ----------
const HIDEOUT_COUNT = 3;
const hideouts = []; // { cx, cz, beacon, light, guards, cleared }
const hideoutMarkersEl = document.getElementById('hideout-markers');
const hideoutMarkerEls = [];

function startHideoutAssault() {
    gamePhase = 'hideout';
    for (const h of hideouts) { scene.remove(h.beacon); scene.remove(h.light); }
    hideouts.length = 0;
    showBanner('HIDEOUT ASSAULT', 2500);

    const candidates = buildings.filter((b) => b.maxX - b.minX > 8 && b.maxY > 6);
    const pool = candidates.length >= HIDEOUT_COUNT ? candidates : buildings;
    const chosen = [];
    while (chosen.length < Math.min(HIDEOUT_COUNT, pool.length)) {
        const b = pool[Math.floor(Math.random() * pool.length)];
        if (!chosen.includes(b)) chosen.push(b);
    }

    for (const b of chosen) {
        const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.55 });
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 6, 8), beaconMat);
        beacon.position.set(cx, b.maxY + 3, cz);
        scene.add(beacon);
        const light = new THREE.PointLight(0xff2222, 3, 15);
        light.position.set(cx, b.maxY + 1, cz);
        scene.add(light);

        const guards = [];
        for (let i = 0; i < 5; i++) {
            spawnZombie(Math.random() < 0.7 ? 'regular' : 'runner');
            const zb = zombies[zombies.length - 1];
            const angle = Math.random() * Math.PI * 2, r = 3 + Math.random() * 3;
            zb.pos.set(cx + Math.cos(angle) * r, 0, cz + Math.sin(angle) * r);
            guards.push(zb);
        }
        hideouts.push({ cx, cz, beacon, light, guards, cleared: false });
    }
}

function updateHideouts() {
    let allCleared = true;
    for (const h of hideouts) {
        if (h.cleared) continue;
        if (h.guards.every((z) => !z.alive)) {
            h.cleared = true;
            scene.remove(h.beacon);
            scene.remove(h.light);
        } else {
            allCleared = false;
        }
    }
    if (allCleared) startBossWave();
}

function updateHideoutMarkers() {
    const active = hideouts.filter((h) => !h.cleared);
    while (hideoutMarkerEls.length < active.length) {
        const el = document.createElement('div');
        el.className = 'hideout-marker';
        el.innerHTML = '<div class="hm-arrow">▲</div><div class="hm-dist"></div>';
        hideoutMarkersEl.appendChild(el);
        hideoutMarkerEls.push(el);
    }
    while (hideoutMarkerEls.length > active.length) {
        hideoutMarkerEls.pop().remove();
    }
    active.forEach((h, i) => {
        const el = hideoutMarkerEls[i];
        const worldPos = new THREE.Vector3(h.cx, h.beacon.position.y, h.cz);
        const toTarget = worldPos.clone().sub(camera.position);
        const dist = toTarget.length();
        const camDir = new THREE.Vector3();
        camera.getWorldDirection(camDir);
        const behind = toTarget.dot(camDir) < 0;

        const ndc = worldPos.clone().project(camera);
        let sx = ndc.x, sy = ndc.y;
        if (behind) { sx = -sx; sy = -sy; }
        const margin = 0.9;
        if (behind || Math.abs(sx) > margin || Math.abs(sy) > margin) {
            const scale = margin / Math.max(Math.abs(sx), Math.abs(sy), 0.0001);
            sx *= scale; sy *= scale;
        }
        const screenX = (sx * 0.5 + 0.5) * window.innerWidth;
        const screenY = (-sy * 0.5 + 0.5) * window.innerHeight;
        el.style.left = `${screenX}px`;
        el.style.top = `${screenY}px`;
        el.querySelector('.hm-dist').textContent = `${Math.round(dist)}m`;
        const angle = Math.atan2(screenX - window.innerWidth / 2, -(screenY - window.innerHeight / 2));
        el.querySelector('.hm-arrow').style.transform = `rotate(${angle}rad)`;
    });
}

// ---------- Boss ----------
let currentBoss = null;
const bossBarWrapEl = document.getElementById('boss-bar-wrap');
const bossNameEl = document.getElementById('boss-name');
const bossBarEl = document.getElementById('boss-bar');

function startBossWave() {
    gamePhase = 'boss';
    showBanner(`WAVE ${wave} - BOSS`, 2500);
    spawnZombie('boss');
    currentBoss = zombies[zombies.length - 1];
    currentBoss.pos.set(blockCenter(PLAZA_INDEX), 0, blockCenter(PLAZA_INDEX) - 6);
    bossNameEl.textContent = 'THE ABOMINATION';
    bossBarWrapEl.classList.remove('hidden');
    updateBossBar();
}

function updateBossBar() {
    if (!currentBoss) return;
    const pct = Math.max(0, currentBoss.health / currentBoss.maxHealth) * 100;
    bossBarEl.style.width = `${pct}%`;
}

function updateWaveManager(dt) {
    if (gamePhase === 'wave') {
        if (!waveActive) return;
        if (zombiesToSpawn > 0) {
            spawnTimer -= dt;
            if (spawnTimer <= 0) {
                spawnZombie(pickZombieType());
                zombiesToSpawn--;
                spawnTimer = 0.9;
            }
        } else if (zombies.every((z) => !z.alive)) {
            waveActive = false;
            setTimeout(() => showWaveCompleteOverlay(), 800);
        }
    } else if (gamePhase === 'hideout') {
        updateHideouts();
        updateHideoutMarkers();
    } else if (gamePhase === 'boss') {
        updateBossBar();
        if (currentBoss && !currentBoss.alive) {
            bossBarWrapEl.classList.add('hidden');
            currentBoss = null;
            cityProgression++;
            generateCity();
            gamePhase = 'wave';
            waveActive = false;
            setTimeout(() => showWaveCompleteOverlay(), 1200);
        }
    }
}

const waveCompleteEl = document.getElementById('wave-complete');
const wcPointsEl = document.getElementById('wc-points');
const wcGunsEl = document.getElementById('wc-guns');
const wcContinueBtn = document.getElementById('wc-continue');

function renderWaveCompleteGuns() {
    wcGunsEl.innerHTML = '';
    for (const key of GUN_ORDER) {
        const gun = WEAPONS[key];
        if (!gun.unlockCost) continue; // starting weapon, always owned
        const btn = document.createElement('button');
        btn.className = 'wc-gun-btn';
        if (unlockedGuns.has(key)) {
            btn.classList.add('owned');
            btn.disabled = true;
            btn.innerHTML = `<span>${gun.name}</span><span>Owned</span>`;
        } else {
            btn.disabled = player.points < gun.unlockCost;
            btn.innerHTML = `<span>${gun.name}</span><span>${gun.unlockCost} pts</span>`;
            btn.addEventListener('click', () => {
                if (player.points < gun.unlockCost) return;
                player.points -= gun.unlockCost;
                unlockedGuns.add(key);
                updateTopHud();
                renderWaveCompleteGuns();
                renderToolbar();
            });
        }
        wcGunsEl.appendChild(btn);
    }
    wcPointsEl.textContent = player.points;
}

function showWaveCompleteOverlay() {
    document.exitPointerLock();
    renderWaveCompleteGuns();
    waveCompleteEl.classList.remove('hidden');
}

wcContinueBtn.addEventListener('click', () => {
    waveCompleteEl.classList.add('hidden');
    wave++;
    if (wave % BOSS_INTERVAL === 0) {
        startHideoutAssault();
    } else {
        startWave();
    }
    canvas.requestPointerLock();
});

startWave();

// ---------- Effects: hit marker, damage numbers, muzzle flash, screen shake ----------
const hitMarkerEl = document.getElementById('hit-marker');
function showHitMarker() {
    hitMarkerEl.classList.remove('show');
    void hitMarkerEl.offsetWidth;
    hitMarkerEl.classList.add('show');
    playHitDing();
}

const dmgLayer = document.getElementById('damage-numbers');
const tmpVec = new THREE.Vector3();
function spawnDamageNumber(worldPos, amount, isHead) {
    tmpVec.set(worldPos.x, worldPos.y + 1.6, worldPos.z);
    tmpVec.project(camera);
    if (tmpVec.z > 1) return;
    const x = (tmpVec.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-tmpVec.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement('div');
    el.className = 'dmg-num' + (isHead ? ' headshot' : '');
    el.textContent = isHead ? `${amount}!` : `${amount}`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    dmgLayer.appendChild(el);
    setTimeout(() => el.remove(), 800);
}

let muzzleFlashTime = 0;
const MUZZLE_FLASH_DURATION = 70; // ms
// Point light + small emissive plane at roughly the gun's muzzle, attached to the camera so it
// follows the viewmodel. Both are hidden/zeroed by default and only appear briefly on fire.
const muzzleFlashLight = new THREE.PointLight(0xffcc66, 0, 4, 2);
muzzleFlashLight.position.set(0.32, -0.12, -1.05);
camera.add(muzzleFlashLight);
const muzzleFlashMat = new THREE.MeshBasicMaterial({ color: 0xffddaa, transparent: true, opacity: 0, depthWrite: false });
const muzzleFlashMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), muzzleFlashMat);
muzzleFlashMesh.position.copy(muzzleFlashLight.position);
camera.add(muzzleFlashMesh);

function triggerMuzzleFlash() {
    muzzleFlashTime = performance.now();
}

function updateMuzzleFlash() {
    const elapsed = performance.now() - muzzleFlashTime;
    if (elapsed >= 0 && elapsed < MUZZLE_FLASH_DURATION) {
        const t = 1 - elapsed / MUZZLE_FLASH_DURATION;
        muzzleFlashLight.intensity = 4 * t;
        muzzleFlashMat.opacity = 0.9 * t;
        muzzleFlashMesh.rotation.z = Math.random() * Math.PI;
    } else {
        muzzleFlashLight.intensity = 0;
        muzzleFlashMat.opacity = 0;
    }
}

let shakeIntensity = 0;
function triggerScreenShake(intensity) {
    shakeIntensity = Math.max(shakeIntensity, intensity);
}

updateWeaponHud();
updateTopHud();
updateGrenadeHud();

// ---------- Main loop ----------
let lastTime = performance.now();
function animate() {
    requestAnimationFrame(animate);
    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    updateDayNightCycle();

    if (player.alive && pointerLocked) {
        handleMovementAndPhysics(dt);
        updateZombies(dt);
        updateWaveManager(dt);
        updateRockets(dt);
        updateGrenades(dt);
        updateFlameParticles(dt);
        updateAmmoCrates();
        if (mouseHeld && WEAPONS[currentGunKey].continuous) fireWeapon();
        pruneDeadZombies();
    }

    applyCameraTransform();
    updateViewmodelAnim();
    updateMuzzleFlash();
    renderer.render(scene, camera);
}

function updateViewmodelAnim() {
    const vm = viewmodels[currentGunKey];
    const mag = vm.userData.magazine;
    const reloadingNow = ammoState[currentGunKey].reloading;
    if (reloadingNow) {
        const t = Math.min(1, (performance.now() - reloadStartTime) / reloadDuration);
        const dip = Math.sin(t * Math.PI);
        vm.position.y = vm.userData.baseY - dip * 0.15;
        vm.rotation.x = dip * 0.6;

        if (mag) {
            const restY = mag.userData.baseY || 0;
            if (t < 0.35) {
                // old magazine drops free and tumbles away
                const dropT = t / 0.35;
                mag.visible = true;
                mag.position.y = restY - dropT * 0.4;
                mag.rotation.z = dropT * 0.9;
            } else if (t < 0.65) {
                // hand is grabbing a fresh magazine - none attached to the gun right now
                mag.visible = false;
            } else {
                // new magazine slides up and seats into place
                const inT = (t - 0.65) / 0.35;
                mag.visible = true;
                mag.position.y = restY - (1 - inT) * 0.4;
                mag.rotation.z = (1 - inT) * 0.25;
            }
        }
    } else {
        vm.position.y = vm.userData.baseY;
        vm.rotation.x = 0;
        if (mag) {
            mag.visible = true;
            mag.position.y = mag.userData.baseY || 0;
            mag.rotation.z = 0;
        }
    }
}

function handleMovementAndPhysics(dt) {
    const nearbyLadder = findNearbyLadder(player.pos.x, player.pos.z);
    if (!player.climbing && nearbyLadder && keys['ArrowUp'] &&
        player.pos.y >= nearbyLadder.bottomY - 0.5 && player.pos.y <= nearbyLadder.topY + 0.5) {
        player.climbing = true;
    }
    if (player.climbing) {
        if (!nearbyLadder) {
            player.climbing = false;
        } else {
            const climbSpeed = 3.5;
            if (keys['ArrowUp']) player.pos.y += climbSpeed * dt;
            if (keys['ArrowDown']) player.pos.y -= climbSpeed * dt;
            player.velY = 0;
            if (player.pos.y >= nearbyLadder.topY) {
                player.pos.y = nearbyLadder.topY;
                player.climbing = false;
                player.grounded = true;
            } else if (player.pos.y <= nearbyLadder.bottomY) {
                player.pos.y = nearbyLadder.bottomY;
                player.climbing = false;
                player.grounded = true;
            }
            return;
        }
    }

    let moveX = 0, moveZ = 0;
    const forward = keys['ArrowUp'] ? 1 : keys['ArrowDown'] ? -1 : 0;
    const strafe = keys['ArrowRight'] ? 1 : keys['ArrowLeft'] ? -1 : 0;

    if (forward !== 0 || strafe !== 0) {
        const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
        const fx = -sinY, fz = -cosY;
        const rx = cosY, rz = -sinY;
        moveX = (fx * forward + rx * strafe);
        moveZ = (fz * forward + rz * strafe);
        const len = Math.hypot(moveX, moveZ) || 1;
        moveX = (moveX / len) * player.speed * dt;
        moveZ = (moveZ / len) * player.speed * dt;
    }

    if (moveX !== 0 || moveZ !== 0) {
        const moved = resolveMovement(player.pos, moveX, moveZ, player.radius, player.pos.y);
        player.pos.x = moved.x;
        player.pos.z = moved.z;
    }

    const structureY = structureHeightAt(player.pos.x, player.pos.z, player.pos.y);
    const groundHeight = structureY !== null
        ? structureY
        : Math.max(terrainHeightAt(player.pos.x, player.pos.z), carRoofHeightAt(player.pos.x, player.pos.z));
    if (keys['Space'] && player.grounded) {
        player.velY = 8.5;
        player.grounded = false;
    }
    player.velY -= 18 * dt;
    player.pos.y += player.velY * dt;
    if (player.pos.y <= groundHeight) {
        player.pos.y = groundHeight;
        player.velY = 0;
        player.grounded = true;
    }
}

function updateRockets(dt) {
    for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        const step = r.dir.clone().multiplyScalar(r.speed * dt);
        r.pos.add(step);
        r.mesh.position.copy(r.pos);
        r.traveled += step.length();

        let exploded = false;
        if (collidesWithSolids(r.pos.x, r.pos.z, 0.2)) exploded = true;
        if (r.pos.y <= terrainHeightAt(r.pos.x, r.pos.z)) exploded = true;
        for (const z of zombies) {
            if (z.alive && r.pos.distanceTo(z.pos) < z.bodyRadius + 0.3) { exploded = true; break; }
        }
        if (r.traveled > 150) exploded = true;

        if (exploded) {
            explodeAt(r.pos, r.damage, r.splashRadius);
            scene.remove(r.mesh);
            rockets.splice(i, 1);
        }
    }
}

function applyCameraTransform() {
    let shakeX = 0, shakeY = 0;
    if (shakeIntensity > 0.001) {
        shakeX = (Math.random() - 0.5) * shakeIntensity;
        shakeY = (Math.random() - 0.5) * shakeIntensity;
        shakeIntensity *= 0.9;
    } else {
        shakeIntensity = 0;
    }
    camera.position.set(
        player.pos.x + shakeX,
        player.pos.y + EYE_HEIGHT + shakeY,
        player.pos.z
    );
    camera.rotation.order = 'YXZ';
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;
}

animate();
