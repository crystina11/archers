// Game Constants
const ARROW_TYPES = {
    NORMAL: { speed: 15, damage: 10, color: '#fff', size: 8 },
    FIRE: { speed: 12, damage: 15, color: '#ff6b6b', size: 10, effect: 'burn' },
    ICE: { speed: 12, damage: 12, color: '#4ecdc4', size: 10, effect: 'slow' },
    LIGHTNING: { speed: 20, damage: 8, color: '#ffe66d', size: 6, effect: 'stun' },
    POISON: { speed: 10, damage: 8, color: '#95e1d3', size: 9, effect: 'poison' }
};

// Game State
let canvas, ctx;
let gameRunning = false;
let players = [];
let arrows = [];
let particles = [];
let selectedArrowType = 'NORMAL';
let peerConnection = null;
let dataChannel = null;
let isHost = false;
let roomId = '';

// Initialize Canvas
function initCanvas() {
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
}

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}

// Player Class
class Player {
    constructor(x, y, color, controls) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.controls = controls;
        this.health = 100;
        this.maxHealth = 100;
        this.velocityX = 0;
        this.velocityY = 0;
        this.speed = 6;
        this.friction = 0.85;
        this.isGrounded = false;
        this.facing = 1;
        this.animFrame = 0;
        this.animTimer = 0;
        this.isMoving = false;
        this.shootCooldown = 0;
        this.arrowType = 'NORMAL';
        this.effects = [];
    }
    
    update() {
        // Apply gravity
        this.velocityY += 0.8;
        
        // Apply friction
        this.velocityX *= this.friction;
        
        // Update position
        this.x += this.velocityX;
        this.y += this.velocityY;
        
        // Ground collision
        const groundY = canvas.height - 100;
        if (this.y > groundY) {
            this.y = groundY;
            this.velocityY = 0;
            this.isGrounded = true;
        } else {
            this.isGrounded = false;
        }
        
        // Wall collision
        if (this.x < 30) this.x = 30;
        if (this.x > canvas.width - 30) this.x = canvas.width - 30;
        
        // Update animation
        if (Math.abs(this.velocityX) > 0.5) {
            this.isMoving = true;
            this.animTimer++;
            if (this.animTimer > 5) {
                this.animFrame = (this.animFrame + 1) % 4;
                this.animTimer = 0;
            }
        } else {
            this.isMoving = false;
            this.animFrame = 0;
        }
        
        // Update shoot cooldown
        if (this.shootCooldown > 0) this.shootCooldown--;
        
        // Update effects
        this.effects = this.effects.filter(effect => {
            effect.duration--;
            return effect.duration > 0;
        });
    }
    
    draw() {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.scale(this.facing, 1);
        
        // Draw shadow
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(0, 45, 25, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Animation offset for legs
        const legOffset = this.isMoving ? Math.sin(this.animFrame * Math.PI / 2) * 10 : 0;
        const armOffset = this.isMoving ? Math.cos(this.animFrame * Math.PI / 2) * 8 : 0;
        
        // Draw stickman body parts with comic style
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        
        // Legs
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.lineTo(-8 + legOffset, 0);
        ctx.stroke();
        
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.lineTo(8 - legOffset, 0);
        ctx.stroke();
        
        // Arms
        ctx.beginPath();
        ctx.moveTo(0, -35);
        ctx.lineTo(-12 + armOffset, -20);
        ctx.stroke();
        
        ctx.beginPath();
        ctx.moveTo(0, -35);
        ctx.lineTo(12 - armOffset, -20);
        ctx.stroke();
        
        // Body
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.lineTo(0, -50);
        ctx.stroke();
        
        // Head (comic style with outline)
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(0, -60, 15, 0, Math.PI * 2);
        ctx.fill();
        
        // Head outline
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.stroke();
        
        // Eyes (directional)
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(5, -62, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(6, -62, 2, 0, Math.PI * 2);
        ctx.fill();
        
        // Comic style mouth
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(3, -55, 5, 0.2, Math.PI - 0.2);
        ctx.stroke();
        
        // Draw bow if holding
        if (!this.isMoving && this.shootCooldown === 0) {
            this.drawBow();
        }
        
        ctx.restore();
    }
    
    drawBow() {
        ctx.strokeStyle = '#8B4513';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(15, -35, 12, -Math.PI/2, Math.PI/2, false);
        ctx.stroke();
        
        // Bow string
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(15, -47);
        ctx.lineTo(15, -23);
        ctx.stroke();
    }
    
    move(direction) {
        this.velocityX += direction * this.speed;
        if (direction !== 0) {
            this.facing = direction > 0 ? 1 : -1;
        }
    }
    
    jump() {
        if (this.isGrounded) {
            this.velocityY = -18;
            this.isGrounded = false;
        }
    }
    
    shoot() {
        if (this.shootCooldown > 0) return;
        
        const arrowData = ARROW_TYPES[this.arrowType];
        const arrow = new Arrow(
            this.x + this.facing * 30,
            this.y - 35,
            this.facing * arrowData.speed,
            0,
            this.arrowType,
            this.color
        );
        arrows.push(arrow);
        
        // Recoil animation
        this.velocityX -= this.facing * 2;
        this.shootCooldown = 20;
        
        // Send to network if multiplayer
        if (dataChannel && dataChannel.readyState === 'open') {
            dataChannel.send(JSON.stringify({
                type: 'shoot',
                playerId: players.indexOf(this),
                arrowType: this.arrowType
            }));
        }
    }
    
    takeDamage(amount) {
        this.health -= amount;
        createParticles(this.x, this.y - 40, this.color, 10);
        
        if (this.health <= 0) {
            this.health = 0;
            endGame(players.indexOf(this) === 0 ? 1 : 0);
        }
        
        updateHealthBars();
    }
}

// Arrow Class
class Arrow {
    constructor(x, y, vx, vy, type, ownerColor) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.type = type;
        this.ownerColor = ownerColor;
        this.rotation = Math.atan2(vy, vx);
        this.active = true;
    }
    
    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.vy += 0.3; // Gravity
        this.rotation = Math.atan2(this.vy, this.vx);
        
        // Remove if out of bounds
        if (this.x < -50 || this.x > canvas.width + 50 || this.y > canvas.height + 50) {
            this.active = false;
        }
    }
    
    draw() {
        const arrowData = ARROW_TYPES[this.type];
        
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rotation);
        
        // Arrow trail effect
        if (this.type === 'FIRE') {
            ctx.fillStyle = 'rgba(255, 107, 107, 0.3)';
            ctx.beginPath();
            ctx.moveTo(-20, 0);
            ctx.lineTo(-5, 0);
            ctx.strokeStyle = 'rgba(255, 107, 107, 0.5)';
            ctx.lineWidth = 3;
            ctx.stroke();
        }
        
        // Arrow shaft
        ctx.strokeStyle = '#8B4513';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-15, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
        
        // Arrow head
        ctx.fillStyle = arrowData.color;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(0, -5);
        ctx.lineTo(0, 5);
        ctx.closePath();
        ctx.fill();
        
        // Arrow fletching
        ctx.fillStyle = this.ownerColor;
        ctx.beginPath();
        ctx.moveTo(-15, 0);
        ctx.lineTo(-20, -4);
        ctx.lineTo(-18, 0);
        ctx.lineTo(-20, 4);
        ctx.closePath();
        ctx.fill();
        
        ctx.restore();
    }
}

// Particle Class
class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.vx = (Math.random() - 0.5) * 10;
        this.vy = (Math.random() - 0.5) * 10;
        this.life = 1;
        this.decay = Math.random() * 0.03 + 0.02;
    }
    
    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.vy += 0.2;
        this.life -= this.decay;
    }
    
    draw() {
        ctx.globalAlpha = this.life;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
    }
}

function createParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        particles.push(new Particle(x, y, color));
    }
}

// Input Handling
const keys = {};

function handleInput() {
    if (!gameRunning) return;
    
    // Player 1 (WASD + Space)
    if (keys['KeyW']) players[0].jump();
    if (keys['KeyA']) players[0].move(-1);
    if (keys['KeyD']) players[0].move(1);
    if (keys['Space']) players[0].shoot();
    
    // Player 2 (Arrows + Enter)
    if (keys['ArrowUp']) players[1].jump();
    if (keys['ArrowLeft']) players[1].move(-1);
    if (keys['ArrowRight']) players[1].move(1);
    if (keys['Enter']) players[1].shoot();
}

document.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    e.preventDefault();
});

document.addEventListener('keyup', (e) => {
    keys[e.code] = false;
});

// Touch Controls for Mobile
let touchControls = {
    p1: { up: false, left: false, right: false, shoot: false },
    p2: { up: false, left: false, right: false, shoot: false }
};

function setupTouchControls() {
    // Player 1 touch zone (left side)
    const p1Zone = { x: 0, y: canvas.height / 2, width: canvas.width / 2, height: canvas.height / 2 };
    
    // Player 2 touch zone (right side)
    const p2Zone = { x: canvas.width / 2, y: canvas.height / 2, width: canvas.width / 2, height: canvas.height / 2 };
    
    canvas.addEventListener('touchstart', handleTouch);
    canvas.addEventListener('touchmove', handleTouch);
    canvas.addEventListener('touchend', handleTouchEnd);
}

function handleTouch(e) {
    e.preventDefault();
    const touches = e.touches;
    
    for (let i = 0; i < touches.length; i++) {
        const touch = touches[i];
        const x = touch.clientX;
        const y = touch.clientY;
        
        if (x < canvas.width / 2) {
            // Player 1 controls
            if (y < canvas.height - 100) {
                players[0].jump();
            } else {
                if (x < canvas.width / 4) {
                    players[0].move(-1);
                } else {
                    players[0].move(1);
                }
            }
        } else {
            // Player 2 controls
            if (y < canvas.height - 100) {
                players[1].jump();
            } else {
                if (x < canvas.width * 0.75) {
                    players[1].move(-1);
                } else {
                    players[1].move(1);
                }
            }
        }
    }
}

function handleTouchEnd(e) {
    e.preventDefault();
}

// Game Functions
function initGame() {
    players = [
        new Player(100, canvas.height - 200, '#ff6b6b', { up: 'W', left: 'A', right: 'D', shoot: 'Space' }),
        new Player(canvas.width - 100, canvas.height - 200, '#4ecdc4', { up: 'ArrowUp', left: 'ArrowLeft', right: 'ArrowRight', shoot: 'Enter' })
    ];
    arrows = [];
    particles = [];
    gameRunning = true;
    updateHealthBars();
}

function updateHealthBars() {
    document.querySelector('#p1-health .health-fill').style.width = players[0].health + '%';
    document.querySelector('#p2-health .health-fill').style.width = players[1].health + '%';
}

function checkCollisions() {
    arrows.forEach(arrow => {
        if (!arrow.active) return;
        
        players.forEach((player, index) => {
            // Don't hit yourself
            if (players[index].color === arrow.ownerColor) return;
            
            const dx = arrow.x - player.x;
            const dy = arrow.y - (player.y - 40);
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance < 30) {
                arrow.active = false;
                const arrowData = ARROW_TYPES[arrow.type];
                player.takeDamage(arrowData.damage);
                createParticles(arrow.x, arrow.y, arrowData.color, 5);
            }
        });
    });
}

function drawBackground() {
    // Comic style gradient background
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, '#1a1a2e');
    gradient.addColorStop(1, '#16213e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Draw comic-style ground
    ctx.fillStyle = '#0f3460';
    ctx.fillRect(0, canvas.height - 100, canvas.width, 100);
    
    // Ground highlight
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, canvas.height - 100, canvas.width, 10);
    
    // Decorative comic elements
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 2;
    for (let i = 0; i < canvas.width; i += 50) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, canvas.height);
        ctx.stroke();
    }
}

function gameLoop() {
    if (!gameRunning) return;
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Draw background
    drawBackground();
    
    // Handle input
    handleInput();
    
    // Update players
    players.forEach(player => player.update());
    
    // Update arrows
    arrows.forEach(arrow => arrow.update());
    arrows = arrows.filter(arrow => arrow.active);
    
    // Update particles
    particles.forEach(particle => particle.update());
    particles = particles.filter(particle => particle.life > 0);
    
    // Check collisions
    checkCollisions();
    
    // Draw everything
    particles.forEach(particle => particle.draw());
    arrows.forEach(arrow => arrow.draw());
    players.forEach(player => player.draw());
    
    requestAnimationFrame(gameLoop);
}

function startLocalGame() {
    document.getElementById('menu').style.display = 'none';
    initGame();
    setupTouchControls();
    gameLoop();
}

function endGame(winnerIndex) {
    gameRunning = false;
    document.getElementById('winnerText').textContent = `PLAYER ${winnerIndex + 1} WINS!`;
    document.getElementById('gameOver').style.display = 'flex';
}

function resetGame() {
    document.getElementById('gameOver').style.display = 'none';
    initGame();
    gameRunning = true;
    gameLoop();
}

function showMenu() {
    document.getElementById('gameOver').style.display = 'none';
    document.getElementById('menu').style.display = 'flex';
}

// PeerJS Integration for Online Play
function createRoom() {
    // Generate random room ID
    roomId = Math.random().toString(36).substring(7);
    document.getElementById('roomId').textContent = `Room ID: ${roomId}`;
    document.getElementById('roomId').textContent += '\nShare this with your friend!';
    
    isHost = true;
    initPeer();
}

function joinRoom() {
    const room = prompt('Enter Room ID:');
    if (room) {
        roomId = room;
        isHost = false;
        initPeer();
    }
}

function initPeer() {
    // Note: In production, you'd use a proper PeerJS server
    // For Netlify deployment, consider using WebRTC with a signaling server
    console.log('Initializing peer connection for room:', roomId);
    
    // Simulated peer connection for demo
    setTimeout(() => {
        document.getElementById('menu').style.display = 'none';
        initGame();
        setupTouchControls();
        gameLoop();
    }, 1000);
}

// Initialize on load
window.onload = () => {
    initCanvas();
};
