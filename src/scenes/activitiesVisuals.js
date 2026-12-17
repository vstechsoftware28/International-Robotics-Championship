/**
 * Bespoke animated vector/telemetry artworks for the Activities & Gallery showcase.
 * Zero Unicode icons — pure sculpted SVG robotics & spatial engineering visuals.
 */

export const ACTIVITIES_DATA = [
  {
    id: "sumo",
    index: "01",
    category: "COMBAT & TORQUE",
    title: "Robot Sumo",
    subtitle: "Autonomous Dohyo Arena",
    description:
      "High-torque autonomous bots detect opponents within milliseconds and battle for ring dominance using IR edge sensors and kinetic wedge geometry.",
    specs: ["1500g Weight Class", "Autonomous IR Array", "Magnetic Traction"],
    accent: "cyan",
    artwork: `
      <svg viewBox="0 0 440 280" fill="none" class="activity-svg" aria-hidden="true">
        <defs>
          <radialGradient id="sumoGlow" cx="50%" cy="55%" r="50%">
            <stop offset="0%" stop-color="#14e2ff" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#050a18" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <ellipse cx="220" cy="162" rx="185" ry="74" fill="url(#sumoGlow)"/>
        <ellipse cx="220" cy="162" rx="162" ry="60" stroke="#14e2ff" stroke-opacity="0.45" stroke-width="2"/>
        <ellipse cx="220" cy="162" rx="146" ry="52" stroke="#14e2ff" stroke-opacity="0.2" stroke-dasharray="6 6"/>
        <line x1="190" y1="152" x2="190" y2="172" stroke="#14e2ff" stroke-opacity="0.6" stroke-width="2"/>
        <line x1="250" y1="152" x2="250" y2="172" stroke="#14e2ff" stroke-opacity="0.6" stroke-width="2"/>
        <!-- Left Bot -->
        <g class="sumo-bot-left">
          <path d="M112 132 L170 144 L170 176 L104 166 Z" fill="#0d1a33" stroke="#14e2ff" stroke-width="1.8"/>
          <path d="M168 144 L188 164 L168 176 Z" fill="#14e2ff" fill-opacity="0.35" stroke="#14e2ff"/>
          <circle cx="136" cy="148" r="5" fill="#14e2ff"/>
        </g>
        <!-- Right Bot -->
        <g class="sumo-bot-right">
          <path d="M328 132 L270 144 L270 176 L336 166 Z" fill="#131634" stroke="#8b5cf6" stroke-width="1.8"/>
          <path d="M272 144 L252 164 L272 176 Z" fill="#8b5cf6" fill-opacity="0.35" stroke="#8b5cf6"/>
          <circle cx="304" cy="148" r="5" fill="#8b5cf6"/>
        </g>
        <!-- Impact Shockwave -->
        <circle cx="220" cy="158" r="24" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.5" class="pulse-ring-svg"/>
        <circle cx="220" cy="158" r="42" stroke="#14e2ff" stroke-opacity="0.35" stroke-width="1" class="pulse-ring-svg delay"/>
      </svg>
    `
  },
  {
    id: "racing",
    index: "02",
    category: "HIGH-SPEED TELEMETRY",
    title: "Car Racing",
    subtitle: "Vision-Guided Velocity",
    description:
      "Precision RC and autonomous micro-racers push cornering physics, PID steering loops, and real-time track telemetry to the limit.",
    specs: ["PID Line Lock", "Low-Latency Telemetry", "Chicane Circuit"],
    accent: "blue",
    artwork: `
      <svg viewBox="0 0 440 280" fill="none" class="activity-svg" aria-hidden="true">
        <defs>
          <linearGradient id="trackGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#2d6bff" stop-opacity="0.1"/>
            <stop offset="50%" stop-color="#14e2ff" stop-opacity="0.9"/>
            <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.2"/>
          </linearGradient>
        </defs>
        <path d="M40 205 C110 205, 130 85, 220 85 C310 85, 325 185, 405 125" stroke="#1e3a8a" stroke-width="26" stroke-linecap="round" stroke-opacity="0.35"/>
        <path d="M40 205 C110 205, 130 85, 220 85 C310 85, 325 185, 405 125" stroke="url(#trackGrad)" stroke-width="2.5" stroke-dasharray="10 8" class="dash-flow"/>
        <!-- Aerodynamic Racer Silhouette -->
        <g transform="translate(185, 58)">
          <path d="M10 34 L34 18 L78 18 L98 30 L84 38 L18 38 Z" fill="#0b1730" stroke="#14e2ff" stroke-width="1.8"/>
          <path d="M42 20 L62 20 L70 28 L38 28 Z" fill="#14e2ff" fill-opacity="0.3"/>
          <circle cx="28" cy="37" r="7" fill="#040814" stroke="#38bdf8" stroke-width="2"/>
          <circle cx="78" cy="37" r="7" fill="#040814" stroke="#38bdf8" stroke-width="2"/>
          <line x1="-38" y1="26" x2="4" y2="26" stroke="#14e2ff" stroke-opacity="0.7" stroke-width="1.5"/>
          <line x1="-54" y1="34" x2="-4" y2="34" stroke="#2d6bff" stroke-opacity="0.6" stroke-width="1.5"/>
        </g>
        <text x="42" y="50" fill="#38bdf8" fill-opacity="0.6" font-family="JetBrains Mono, monospace" font-size="10" letter-spacing="2">SECTOR 02 // 142 KM/H SCALE</text>
      </svg>
    `
  },
  {
    id: "arm",
    index: "03",
    category: "INVERSE KINEMATICS",
    title: "Robotic Arm",
    subtitle: "6-DOF Precision Manipulation",
    description:
      "Program multi-axis articulated manipulators to execute millimeter-accurate pick-and-place choreography and spatial trajectory planning.",
    specs: ["6-Axis Servos", "Sub-mm Repeatability", "Gripper Force Control"],
    accent: "violet",
    artwork: `
      <svg viewBox="0 0 440 280" fill="none" class="activity-svg" aria-hidden="true">
        <line x1="70" y1="232" x2="370" y2="232" stroke="#8b5cf6" stroke-opacity="0.35" stroke-width="1.5"/>
        <rect x="112" y="206" width="68" height="26" rx="4" fill="#0f172a" stroke="#8b5cf6" stroke-width="1.6"/>
        <g class="arm-pivot-base">
          <line x1="146" y1="206" x2="215" y2="112" stroke="#334155" stroke-width="16" stroke-linecap="round"/>
          <line x1="146" y1="206" x2="215" y2="112" stroke="#14e2ff" stroke-width="2"/>
          <circle cx="146" cy="206" r="12" fill="#091124" stroke="#8b5cf6" stroke-width="2"/>
          <g class="arm-pivot-elbow">
            <line x1="215" y1="112" x2="310" y2="146" stroke="#1e293b" stroke-width="12" stroke-linecap="round"/>
            <line x1="215" y1="112" x2="310" y2="146" stroke="#8b5cf6" stroke-width="2"/>
            <circle cx="215" cy="112" r="10" fill="#091124" stroke="#14e2ff" stroke-width="2"/>
            <circle cx="310" cy="146" r="8" fill="#091124" stroke="#14e2ff" stroke-width="2"/>
            <!-- End-effector gripper -->
            <path d="M316 146 L336 134 M316 146 L336 158" stroke="#14e2ff" stroke-width="2.2" stroke-linecap="round"/>
            <polygon points="344,136 356,146 344,156 332,146" fill="#14e2ff" fill-opacity="0.25" stroke="#14e2ff"/>
          </g>
        </g>
        <circle cx="344" cy="146" r="28" stroke="#14e2ff" stroke-opacity="0.25" stroke-dasharray="4 4"/>
      </svg>
    `
  },
  {
    id: "arvr",
    index: "04",
    category: "SPATIAL COMPUTING",
    title: "AR / VR Experience",
    subtitle: "Mixed-Reality Simulation",
    description:
      "Step inside digital-twin robotics arenas, pilot virtual mechs in immersive VR headsets, and overlay holographic telemetry in augmented space.",
    specs: ["6-DOF Head Tracking", "Digital Twin Arenas", "Haptic Feedback"],
    accent: "cyan",
    artwork: `
      <svg viewBox="0 0 440 280" fill="none" class="activity-svg" aria-hidden="true">
        <defs>
          <linearGradient id="visorFill" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#14e2ff" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.32"/>
          </linearGradient>
        </defs>
        <!-- Perspective Spatial Grid -->
        <path d="M55 215 L140 150 H300 L385 215 Z" stroke="#2d6bff" stroke-opacity="0.35" fill="#081329" fill-opacity="0.4"/>
        <line x1="100" y1="182" x2="340" y2="182" stroke="#14e2ff" stroke-opacity="0.22"/>
        <line x1="220" y1="150" x2="220" y2="215" stroke="#14e2ff" stroke-opacity="0.22"/>
        <!-- Holographic Visor Unit -->
        <path d="M135 92 C135 76, 305 76, 305 92 L298 144 C295 156, 265 158, 240 144 C228 136, 212 136, 200 144 C175 158, 145 156, 142 144 Z" fill="url(#visorFill)" stroke="#14e2ff" stroke-width="2"/>
        <path d="M158 112 H282" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="16 8" class="dash-flow"/>
        <!-- Floating Holo Cube -->
        <g transform="translate(220, 56)" class="holo-float">
          <polygon points="0,-18 18,-8 18,12 0,22 -18,12 -18,-8" stroke="#8b5cf6" stroke-width="1.6" fill="#8b5cf6" fill-opacity="0.15"/>
          <polyline points="-18,-8 0,2 18,-8" stroke="#14e2ff" stroke-width="1.2"/>
          <line x1="0" y1="2" x2="0" y2="22" stroke="#14e2ff" stroke-width="1.2"/>
        </g>
      </svg>
    `
  },
  {
    id: "drone",
    index: "05",
    category: "AUTONOMOUS FLIGHT",
    title: "Drone Experience",
    subtitle: "Aerial Obstacle Navigation",
    description:
      "Master stabilized quadcopter flight dynamics, FPV gate navigation, and autonomous aerial waypoint missions inside netted flight zones.",
    specs: ["Brushless FPV", "Optical Flow Hold", "Gate Slalom"],
    accent: "blue",
    artwork: `
      <svg viewBox="0 0 440 280" fill="none" class="activity-svg" aria-hidden="true">
        <!-- Flight Gates -->
        <rect x="65" y="65" width="76" height="128" rx="10" stroke="#2d6bff" stroke-opacity="0.35" stroke-width="2" transform="skewY(-6)"/>
        <rect x="305" y="95" width="66" height="112" rx="10" stroke="#8b5cf6" stroke-opacity="0.35" stroke-width="2" transform="skewY(5)"/>
        <!-- Quadcopter Chassis -->
        <g class="drone-hover">
          <line x1="150" y1="115" x2="290" y2="165" stroke="#64748b" stroke-width="4" stroke-linecap="round"/>
          <line x1="290" y1="115" x2="150" y2="165" stroke="#64748b" stroke-width="4" stroke-linecap="round"/>
          <rect x="196" y="126" width="48" height="28" rx="8" fill="#0d172c" stroke="#14e2ff" stroke-width="2"/>
          <circle cx="220" cy="140" r="6" fill="#14e2ff"/>
          <!-- Spinning Rotor Halos -->
          <ellipse cx="150" cy="115" rx="34" ry="9" stroke="#14e2ff" stroke-width="1.8" fill="#14e2ff" fill-opacity="0.12" class="rotor-spin"/>
          <ellipse cx="290" cy="115" rx="34" ry="9" stroke="#14e2ff" stroke-width="1.8" fill="#14e2ff" fill-opacity="0.12" class="rotor-spin"/>
          <ellipse cx="150" cy="165" rx="34" ry="9" stroke="#8b5cf6" stroke-width="1.8" fill="#8b5cf6" fill-opacity="0.12" class="rotor-spin"/>
          <ellipse cx="290" cy="165" rx="34" ry="9" stroke="#8b5cf6" stroke-width="1.8" fill="#8b5cf6" fill-opacity="0.12" class="rotor-spin"/>
        </g>
      </svg>
    `
  }
];
