import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudOff,
  Cpu,
  Database,
  Download,
  Flame,
  FlaskConical,
  Gauge,
  HeartPulse,
  History,
  Info,
  LayoutDashboard,
  Menu,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import SensorChart from './SensorChart.jsx';

// ---------------------------------------------------------------------------
// Constants & Helper Functions
// ---------------------------------------------------------------------------
const MAX_ADC = 4095;
const ONE_HOUR_MS = 60 * 60 * 1000;
const STORAGE_KEY = 'gasguard_demo_settings_v2';

const DEFAULT_SETTINGS = {
  warningThreshold: 1600,
  dangerThreshold: 2600,
  autoStream: true,
  sampleIntervalMs: 2000,
  soundEnabled: true,
  notificationsEnabled: false,
};

const TIMEFRAMES = [
  { id: '1m', label: '1m', ms: 60 * 1000, title: 'Last 1 Minute' },
  { id: '5m', label: '5m', ms: 5 * 60 * 1000, title: 'Last 5 Minutes' },
  { id: '15m', label: '15m', ms: 15 * 60 * 1000, title: 'Last 15 Minutes' },
  { id: '1h', label: '1h', ms: 60 * 60 * 1000, title: 'Last 1 Hour' },
];

const NAV_ITEMS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    subtitle: 'Overview of simulated gas readings, smart alerts & testing',
  },
  {
    id: 'live',
    label: 'Live Monitoring',
    icon: Activity,
    subtitle: 'Real-time style simulated raw ADC gauge & waveform stream',
  },
  {
    id: 'history',
    label: 'Alert History',
    icon: History,
    subtitle: 'Logged warning, danger & system demo events with CSV export',
  },
  {
    id: 'devices',
    label: 'Device Management',
    icon: Cpu,
    subtitle: 'Simulated ESP32 node details & system diagnostics',
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: SettingsIcon,
    subtitle: 'Demo thresholds, alarm sound & browser notifications',
  },
  {
    id: 'about',
    label: 'About Project',
    icon: Info,
    subtitle: 'GasGuard architecture, scope & safety disclaimers',
  },
];

function formatTime(date = new Date()) {
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDateTime(date = new Date()) {
  return `${date.toLocaleDateString([], { month: 'short', day: '2-digit' })}, ${formatTime(date)}`;
}

function formatUptime(totalSeconds) {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

function getGasStatus(adcValue, warningThreshold, dangerThreshold, isConnected) {
  if (!isConnected) return 'offline';
  if (adcValue >= dangerThreshold) return 'danger';
  if (adcValue >= warningThreshold) return 'warning';
  return 'normal';
}

function statusLabel(status) {
  if (status === 'danger') return 'Danger';
  if (status === 'warning') return 'Warning';
  if (status === 'normal') return 'Normal';
  return 'Offline';
}

function clampAdc(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_ADC, Math.round(value)));
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(filename, headers, rows) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

function validateThresholds(warningRaw, dangerRaw) {
  const warn = Number(warningRaw);
  const danger = Number(dangerRaw);
  if (!Number.isFinite(warn) || !Number.isFinite(danger)) {
    return 'Please enter valid numeric ADC threshold values.';
  }
  if (warn < 100 || warn > 3900) {
    return 'Warning threshold must be between 100 and 3900 ADC.';
  }
  if (danger < 200 || danger > 4000) {
    return 'Danger threshold must be between 200 and 4000 ADC.';
  }
  if (danger <= warn) {
    return 'Danger threshold must be strictly greater than warning threshold.';
  }
  if (danger - warn < 100) {
    return 'Keep at least a 100 ADC gap between warning and danger thresholds.';
  }
  return '';
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    const error = validateThresholds(parsed.warningThreshold, parsed.dangerThreshold);
    if (!error) {
      return {
        warningThreshold: Number(parsed.warningThreshold),
        dangerThreshold: Number(parsed.dangerThreshold),
        autoStream: typeof parsed.autoStream === 'boolean' ? parsed.autoStream : true,
        sampleIntervalMs: Number(parsed.sampleIntervalMs) || 2000,
        soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
        notificationsEnabled:
          typeof parsed.notificationsEnabled === 'boolean' &&
          getNotificationPermission() === 'granted'
            ? parsed.notificationsEnabled
            : false,
      };
    }
  } catch {
    // Ignore restricted storage errors
  }
  return DEFAULT_SETTINGS;
}

// Seed multi-resolution simulated readings covering the past 60 minutes
// so 1m, 5m, 15m, and 1h chart filters immediately show useful data.
function createInitialReadings() {
  const now = Date.now();
  const points = [];
  const pushPoint = (offsetMs, value, tag) => {
    const ts = new Date(now - offsetMs);
    points.push({
      id: `seed-${tag}`,
      value: clampAdc(value),
      timestamp: ts,
      timestampMs: ts.getTime(),
      timeLabel: formatTime(ts),
    });
  };

  // 60m to 16m ago (every 4 min)
  const hourSeries = [520, 560, 545, 590, 610, 575, 640, 680, 625, 595, 615];
  hourSeries.forEach((v, i) => pushPoint((58 - i * 4) * 60 * 1000, v, `h-${i}`));

  // 15m to 5m ago (every 1 min, includes a sample simulated spike near 13m ago)
  const fifteenSeries = [630, 820, 1840, 1410, 920, 710, 665, 640, 625, 612];
  fifteenSeries.forEach((v, i) => pushPoint((15 - i) * 60 * 1000, v, `f-${i}`));

  // 5m to 1m ago (every 25 sec)
  const fiveSeries = [615, 628, 602, 635, 650, 622, 608, 632, 645, 618];
  fiveSeries.forEach((v, i) => pushPoint((280 - i * 24) * 1000, v, `m5-${i}`));

  // Last 1 minute (every 4 sec)
  const oneMinSeries = [605, 618, 632, 620, 648, 636, 622, 614, 629, 642, 630, 624, 638, 642];
  oneMinSeries.forEach((v, i) => pushPoint((54 - i * 4) * 1000, v, `m1-${i}`));

  return points;
}

function createInitialAlerts() {
  const now = Date.now();
  return [
    {
      id: 'evt-init-1',
      severity: 'system',
      title: 'Demo Mode Initialized',
      message:
        'Local simulation started with baseline raw ADC readings. Real ESP32 hardware and Firebase are not connected.',
      adcValue: 642,
      timestamp: formatDateTime(new Date(now - 2000)),
      source: 'SIMULATED',
    },
    {
      id: 'evt-init-2',
      severity: 'warning',
      title: 'Sample Warning Threshold Event',
      message:
        'Preloaded simulated event demonstrating a temporary reading above the warning threshold.',
      adcValue: 1840,
      timestamp: formatDateTime(new Date(now - 13 * 60 * 1000)),
      source: 'SIMULATED',
    },
    {
      id: 'evt-init-3',
      severity: 'normal',
      title: 'Simulated Reading Returned to Normal',
      message:
        'Preloaded simulated event confirming raw ADC reading returned below the demo warning threshold.',
      adcValue: 618,
      timestamp: formatDateTime(new Date(now - 10 * 60 * 1000)),
      source: 'SIMULATED',
    },
  ];
}

// ---------------------------------------------------------------------------
// Reusable Semi-Circular Gauge with Normal, Warning & Danger Zone Arcs
// ---------------------------------------------------------------------------
function AdcGauge({ value, warningThreshold, dangerThreshold, isConnected }) {
  const radius = 110;
  const zoneStroke = 10;
  const valueStroke = 18;
  const cx = 150;
  const cy = 148;
  const totalArc = Math.PI * radius;

  const pct = isConnected ? Math.min(1, Math.max(0, value / MAX_ADC)) : 0;
  const warnRatio = Math.min(1, Math.max(0, warningThreshold / MAX_ADC));
  const dangerRatio = Math.min(1, Math.max(warnRatio, dangerThreshold / MAX_ADC));

  const status = getGasStatus(value, warningThreshold, dangerThreshold, isConnected);
  const colorMap = {
    normal: '#22c55e',
    warning: '#f59e0b',
    danger: '#ef4444',
    offline: '#475569',
  };
  const strokeColor = colorMap[status];

  const pointOnArc = (ratio, r = radius) => {
    const angle = Math.PI - ratio * Math.PI;
    return {
      x: cx + r * Math.cos(angle),
      y: cy - r * Math.sin(angle),
    };
  };

  const arcSegment = (startRatio, endRatio, r = radius) => {
    const s = pointOnArc(startRatio, r);
    const e = pointOnArc(endRatio, r);
    return `M ${s.x} ${s.y} A ${r} ${r} 0 0 1 ${e.x} ${e.y}`;
  };

  const needlePt = pointOnArc(pct, radius);
  const warnPt = pointOnArc(warnRatio, radius + 16);
  const dangerPt = pointOnArc(dangerRatio, radius + 16);

  return (
    <div className="gauge-wrap">
      <svg
        className="gauge-svg"
        viewBox="0 0 300 184"
        role="img"
        aria-label="Simulated raw ADC gas sensor gauge with normal, warning, and danger zones"
      >
        {/* Outer colored zone ring showing Normal, Warning, and Danger bands */}
        <path
          d={arcSegment(0, warnRatio, radius + 16)}
          fill="none"
          stroke="rgba(34, 197, 94, 0.55)"
          strokeWidth={zoneStroke - 2}
        />
        <path
          d={arcSegment(warnRatio, dangerRatio, radius + 16)}
          fill="none"
          stroke="rgba(245, 158, 11, 0.65)"
          strokeWidth={zoneStroke - 2}
        />
        <path
          d={arcSegment(dangerRatio, 1, radius + 16)}
          fill="none"
          stroke="rgba(239, 68, 68, 0.72)"
          strokeWidth={zoneStroke - 2}
        />

        {/* Inner main track */}
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={valueStroke}
          strokeLinecap="round"
        />

        {/* Active value arc */}
        {isConnected && (
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={strokeColor}
            strokeWidth={valueStroke}
            strokeLinecap="round"
            strokeDasharray={totalArc}
            strokeDashoffset={totalArc * (1 - pct)}
            style={{
              transition: 'stroke-dashoffset 0.5s cubic-bezier(0.22,1,0.36,1), stroke 0.3s ease',
              filter: `drop-shadow(0 0 10px ${strokeColor}55)`,
            }}
          />
        )}

        {/* Active indicator dot */}
        {isConnected && (
          <circle
            cx={needlePt.x}
            cy={needlePt.y}
            r="5.5"
            fill="#f8fafc"
            stroke={strokeColor}
            strokeWidth="2.5"
          />
        )}

        {/* Threshold marker pins on outer zone ring */}
        <circle cx={warnPt.x} cy={warnPt.y} r="3.5" fill="#fde68a" stroke="#070c18" strokeWidth="1.5" />
        <circle cx={dangerPt.x} cy={dangerPt.y} r="3.5" fill="#fecaca" stroke="#070c18" strokeWidth="1.5" />

        {/* Min / Max scale labels */}
        <text x="20" y="174" fill="#64748b" fontSize="10.5" fontFamily="JetBrains Mono, monospace">
          0
        </text>
        <text
          x="280"
          y="174"
          textAnchor="end"
          fill="#64748b"
          fontSize="10.5"
          fontFamily="JetBrains Mono, monospace"
        >
          4095
        </text>
      </svg>

      <div className="gauge-readout">
        <div
          className="gauge-number mono"
          style={{
            color:
              status === 'danger'
                ? '#fca5a5'
                : status === 'warning'
                  ? '#fcd34d'
                  : status === 'normal'
                    ? '#86efac'
                    : '#64748b',
          }}
        >
          {isConnected ? value : '---'}
        </div>
        <div className="gauge-sub">
          {isConnected
            ? `Simulated Raw ADC · ${Math.round((value / MAX_ADC) * 100)}% of scale (Not PPM)`
            : 'ESP32 – Disconnected (Demo)'}
        </div>
      </div>

      <div className="gauge-zones-legend">
        <span>
          <span className="gauge-zone-dot" style={{ background: '#22c55e' }} />
          Normal (0–{Math.max(0, warningThreshold - 1)})
        </span>
        <span>
          <span className="gauge-zone-dot" style={{ background: '#f59e0b' }} />
          Warning ({warningThreshold}–{Math.max(0, dangerThreshold - 1)})
        </span>
        <span>
          <span className="gauge-zone-dot" style={{ background: '#ef4444' }} />
          Danger ({dangerThreshold}–4095)
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Application Component
// ---------------------------------------------------------------------------
export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshingDevice, setIsRefreshingDevice] = useState(false);

  // Local settings state (persisted in localStorage)
  const [settings, setSettings] = useState(loadSettings);
  const [draftSettings, setDraftSettings] = useState(settings);
  const [notifPermission, setNotifPermission] = useState(getNotificationPermission);

  // Simulated telemetry state
  const [isConnected, setIsConnected] = useState(true);
  const [simMode, setSimMode] = useState('normal'); // 'normal' | 'warning' | 'danger'
  const [isStreamPaused, setIsStreamPaused] = useState(false);
  const [timeframe, setTimeframe] = useState('5m');
  const [readings, setReadings] = useState(() => createInitialReadings());
  const [alerts, setAlerts] = useState(() => createInitialAlerts());
  const [soundMuted, setSoundMuted] = useState(false);
  const [uptimeSeconds, setUptimeSeconds] = useState(0);
  const [lastPingMs, setLastPingMs] = useState(24);
  const [lastTestResult, setLastTestResult] = useState(null);
  const [toastMessage, setToastMessage] = useState('');

  // Alert History filters
  const [alertFilter, setAlertFilter] = useState('all');
  const [alertSearch, setAlertSearch] = useState('');

  const lastReadingRef = useRef(642);
  const toastTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const beepIntervalRef = useRef(null);

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(''), 3000);
  }, []);

  // Append a simulated event to Alert History
  const logAlert = useCallback((severity, title, message, adcValue = null) => {
    const newEntry = {
      id: `evt-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      severity,
      title,
      message,
      adcValue,
      timestamp: formatDateTime(new Date()),
      source: 'SIMULATED',
    };
    setAlerts((prev) => [newEntry, ...prev].slice(0, 120));
  }, []);

  // Send browser notification ONLY when user explicitly enabled & granted permission
  const sendBrowserNotification = useCallback(
    (severity, adcValue) => {
      if (!settings.notificationsEnabled) return;
      if (getNotificationPermission() !== 'granted') return;
      const isDanger = severity === 'danger';
      try {
        new Notification(
          isDanger
            ? 'GasGuard [SIMULATED]: DANGER Alert'
            : 'GasGuard [SIMULATED]: Warning Alert',
          {
            body: `Simulated raw ADC reading reached ${adcValue} / 4095 (Not PPM). Check dashboard.`,
            tag: `gasguard-demo-${severity}`,
          }
        );
      } catch {
        // Ignore browser notification restrictions silently
      }
    },
    [settings.notificationsEnabled]
  );

  // Web Audio API short beep helper (zero extra dependencies)
  const playAlarmBeep = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(840, ctx.currentTime);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.3);
    } catch {
      // Browser may block audio until user interacts
    }
  }, []);

  // Derived current reading & gas status
  const currentReading = readings.length > 0 ? readings[readings.length - 1] : null;
  const previousReading = readings.length > 1 ? readings[readings.length - 2] : null;
  const currentAdc = currentReading ? currentReading.value : 0;
  const deltaAdc =
    isConnected && currentReading && previousReading
      ? currentReading.value - previousReading.value
      : 0;

  const gasStatus = getGasStatus(
    currentAdc,
    settings.warningThreshold,
    settings.dangerThreshold,
    isConnected
  );

  const isAlarmActive = isConnected && gasStatus === 'danger';
  const isSoundPlaying = isAlarmActive && settings.soundEnabled && !soundMuted;

  // Start / stop optional alarm sound when danger state or mute state changes
  useEffect(() => {
    if (beepIntervalRef.current) {
      clearInterval(beepIntervalRef.current);
      beepIntervalRef.current = null;
    }

    if (isSoundPlaying) {
      playAlarmBeep();
      beepIntervalRef.current = setInterval(playAlarmBeep, 1600);
    }

    return () => {
      if (beepIntervalRef.current) {
        clearInterval(beepIntervalRef.current);
        beepIntervalRef.current = null;
      }
    };
  }, [isSoundPlaying, playAlarmBeep]);

  // Clean up audio context & toast timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (beepIntervalRef.current) clearInterval(beepIntervalRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Short initial loading skeleton
  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 450);
    return () => clearTimeout(timer);
  }, []);

  // Track simulated ESP32 session uptime while connected
  useEffect(() => {
    if (!isConnected) return;
    const id = setInterval(() => {
      setUptimeSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [isConnected]);

  // Periodic simulated raw ADC reading generator (retains up to 1 hour of history)
  useEffect(() => {
    if (!isConnected || !settings.autoStream || isStreamPaused || isLoading) return;

    const interval = setInterval(() => {
      const warn = settings.warningThreshold;
      const danger = settings.dangerThreshold;

      let target = 620;
      let jitter = 90;

      if (simMode === 'normal') {
        target = Math.min(warn * 0.45, 700);
        jitter = 95;
      } else if (simMode === 'warning') {
        target = Math.round((warn + danger) / 2);
        jitter = Math.max(60, Math.round((danger - warn) * 0.2));
      } else if (simMode === 'danger') {
        target = Math.min(MAX_ADC - 180, danger + 580);
        jitter = 170;
      }

      const prev = lastReadingRef.current;
      const rawNext = target + (Math.random() - 0.5) * 2 * jitter;
      const smoothed = clampAdc(prev * 0.35 + rawNext * 0.65);

      lastReadingRef.current = smoothed;
      const now = new Date();
      const cutoff = now.getTime() - ONE_HOUR_MS;
      setReadings((prevList) => {
        const trimmed = prevList.filter((p) => (p.timestampMs ?? p.timestamp.getTime()) >= cutoff);
        return [
          ...trimmed.slice(-399),
          {
            id: `rd-${now.getTime()}`,
            value: smoothed,
            timestamp: now,
            timestampMs: now.getTime(),
            timeLabel: formatTime(now),
          },
        ];
      });
      setLastPingMs(18 + Math.floor(Math.random() * 19));
    }, settings.sampleIntervalMs);

    return () => clearInterval(interval);
  }, [isConnected, settings.autoStream, settings.warningThreshold, settings.dangerThreshold, settings.sampleIntervalMs, simMode, isStreamPaused, isLoading]);

  // Filtered readings for selected timeframe (1m, 5m, 15m, 1h)
  const selectedTimeframeObj =
    TIMEFRAMES.find((t) => t.id === timeframe) || TIMEFRAMES[1];

  const chartReadings = useMemo(() => {
    const referenceMs = readings.length > 0
      ? Math.max(Date.now(), readings[readings.length - 1].timestampMs ?? 0)
      : Date.now();
    const cutoff = referenceMs - selectedTimeframeObj.ms;
    return readings.filter((item) => {
      const tsMs = item.timestampMs ?? item.timestamp.getTime();
      return tsMs >= cutoff;
    });
  }, [readings, selectedTimeframeObj.ms]);

  const chartStats = useMemo(() => {
    if (chartReadings.length === 0) return { min: '—', avg: '—', max: '—', count: 0 };
    const values = chartReadings.map((r) => r.value);
    const sum = values.reduce((acc, v) => acc + v, 0);
    return {
      min: Math.min(...values),
      avg: Math.round(sum / values.length),
      max: Math.max(...values),
      count: values.length,
    };
  }, [chartReadings]);

  // Validation message for Settings form
  const thresholdError = validateThresholds(
    draftSettings.warningThreshold,
    draftSettings.dangerThreshold
  );

  // Simulation actions (shared by Controls strip, Smart Alert Panel & Testing Centre)
  const simulateCondition = (mode, fromTestingCentre = false) => {
    if (!isConnected) {
      showToast('Reconnect ESP32 – Simulated Connection first.');
      if (fromTestingCentre) {
        setLastTestResult({
          scenario: mode.toUpperCase(),
          status: 'blocked',
          detail: 'Cannot run gas test while simulated ESP32 is disconnected. Reconnect first.',
          time: formatTime(new Date()),
        });
      }
      return;
    }

    setSimMode(mode);
    setSoundMuted(false);

    let nextValue = 610;
    const now = new Date();
    const tsLabel = formatTime(now);

    if (mode === 'normal') {
      nextValue = clampAdc(Math.min(settings.warningThreshold * 0.4, 650) + Math.random() * 70);
      logAlert(
        'normal',
        'Simulated Normal Reading',
        `Demo raw ADC reading returned below warning threshold (${settings.warningThreshold} ADC). Alarm sound stopped.`,
        nextValue
      );
      setLastTestResult({
        scenario: 'Normal Test',
        status: 'normal',
        detail: `Reading ${nextValue} ADC (simulated) · Status: Normal · Alarm: Inactive`,
        time: tsLabel,
      });
      showToast(`Normal condition simulated (${nextValue} ADC)`);
    } else if (mode === 'warning') {
      nextValue = clampAdc(
        settings.warningThreshold + (settings.dangerThreshold - settings.warningThreshold) * 0.48
      );
      logAlert(
        'warning',
        'Gas Warning Simulated',
        `Simulated raw ADC reading entered warning zone (${settings.warningThreshold}–${
          settings.dangerThreshold - 1
        } ADC).`,
        nextValue
      );
      sendBrowserNotification('warning', nextValue);
      setLastTestResult({
        scenario: 'Warning Test',
        status: 'warning',
        detail: `Reading ${nextValue} ADC (simulated) · Status: Warning · Alert logged`,
        time: tsLabel,
      });
      showToast(`Warning condition simulated (${nextValue} ADC)`);
    } else if (mode === 'danger') {
      nextValue = clampAdc(Math.min(MAX_ADC - 120, settings.dangerThreshold + 620));
      logAlert(
        'danger',
        'CRITICAL GAS DANGER SIMULATED',
        `Simulated raw ADC reading crossed danger threshold (${settings.dangerThreshold} ADC). Alarm Active (demo only — no valve control).`,
        nextValue
      );
      sendBrowserNotification('danger', nextValue);
      setLastTestResult({
        scenario: 'Danger Test',
        status: 'danger',
        detail: `Reading ${nextValue} ADC (simulated) · Status: Danger · Alarm: Active`,
        time: tsLabel,
      });
      showToast(`Danger condition simulated (${nextValue} ADC)`);
    }

    lastReadingRef.current = nextValue;
    const cutoff = now.getTime() - ONE_HOUR_MS;
    setReadings((prev) => {
      const trimmed = prev.filter((p) => (p.timestampMs ?? p.timestamp.getTime()) >= cutoff);
      return [
        ...trimmed.slice(-399),
        {
          id: `sim-${now.getTime()}`,
          value: nextValue,
          timestamp: now,
          timestampMs: now.getTime(),
          timeLabel: tsLabel,
        },
      ];
    });
  };

  const toggleConnection = (fromTestingCentre = false) => {
    const nowLabel = formatTime(new Date());
    if (isConnected) {
      setIsConnected(false);
      setSoundMuted(false);
      logAlert(
        'offline',
        'ESP32 – Disconnected (Demo)',
        'Simulated connection dropped. Data stream stopped until reconnected.',
        null
      );
      setLastTestResult({
        scenario: 'Disconnect Test',
        status: 'offline',
        detail: 'ESP32 – Simulated Connection set to Offline · Stream stopped · Alarm Standby',
        time: nowLabel,
      });
      showToast('Simulated ESP32 disconnected');
    } else {
      setIsRefreshingDevice(true);
      setTimeout(() => {
        setIsConnected(true);
        setIsRefreshingDevice(false);
        logAlert(
          'system',
          'ESP32 – Simulated Connection Restored',
          'Simulated telemetry link resumed. Real hardware is still not connected.',
          lastReadingRef.current
        );
        if (fromTestingCentre) {
          setLastTestResult({
            scenario: 'Reconnect Test',
            status: 'normal',
            detail: 'ESP32 – Simulated Connection restored · Data stream resumed',
            time: formatTime(new Date()),
          });
        }
        showToast('ESP32 – Simulated Connection restored');
      }, 600);
    }
  };

  const handleRefreshDevice = () => {
    setIsRefreshingDevice(true);
    setTimeout(() => {
      setIsRefreshingDevice(false);
      if (isConnected) {
        setLastPingMs(16 + Math.floor(Math.random() * 18));
        showToast('Simulated diagnostics refreshed');
      } else {
        showToast('Simulated device is offline — reconnect first');
      }
    }, 550);
  };

  const resetDemo = () => {
    setIsConnected(true);
    setSimMode('normal');
    setIsStreamPaused(false);
    setSoundMuted(false);
    setUptimeSeconds(0);
    lastReadingRef.current = 642;
    setReadings(createInitialReadings());
    setAlerts(createInitialAlerts());
    setLastTestResult({
      scenario: 'Demo Reset',
      status: 'normal',
      detail: 'Reset to baseline simulated readings (Normal) · Alarm sound stopped',
      time: formatTime(new Date()),
    });
    showToast('Demo state reset to normal baseline');
  };

  const clearAlerts = () => {
    setAlerts([]);
    showToast('Alert history cleared');
  };

  // CSV export handlers
  const handleExportReadingsCsv = () => {
    if (chartReadings.length === 0) {
      showToast('No simulated readings available to export in this range.');
      return;
    }
    const headers = [
      'timestamp',
      'raw_adc_simulated',
      'scale_percent',
      'status',
      'warning_threshold_adc',
      'danger_threshold_adc',
      'data_source',
      'note',
    ];
    const rows = chartReadings.map((r) => [
      r.timestamp.toISOString(),
      r.value,
      `${Math.round((r.value / MAX_ADC) * 100)}%`,
      statusLabel(
        getGasStatus(r.value, settings.warningThreshold, settings.dangerThreshold, true)
      ),
      settings.warningThreshold,
      settings.dangerThreshold,
      'SIMULATED',
      'Raw ADC value only - NOT PPM; demo thresholds are not certified safety limits',
    ]);
    triggerCsvDownload(`gasguard-simulated-readings-${timeframe}.csv`, headers, rows);
    showToast(`Exported ${rows.length} simulated readings (${timeframe}) to CSV`);
  };

  const handleExportAlertsCsv = () => {
    if (alerts.length === 0) {
      showToast('No alert history events available to export.');
      return;
    }
    const headers = [
      'timestamp',
      'severity',
      'title',
      'message',
      'raw_adc_simulated',
      'source',
    ];
    const rows = alerts.map((a) => [
      a.timestamp,
      a.severity.toUpperCase(),
      a.title,
      a.message,
      a.adcValue ?? '',
      a.source,
    ]);
    triggerCsvDownload('gasguard-simulated-alerts.csv', headers, rows);
    showToast(`Exported ${rows.length} simulated alert events to CSV`);
  };

  // Ask notification permission ONLY on explicit user action
  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      showToast('Browser notifications are not supported on this device.');
      return;
    }

    if (Notification.permission === 'granted') {
      const next = !draftSettings.notificationsEnabled;
      setDraftSettings((s) => ({ ...s, notificationsEnabled: next }));
      setSettings((s) => {
        const updated = { ...s, notificationsEnabled: next };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // Ignore storage error
        }
        return updated;
      });
      showToast(next ? 'Demo browser notifications enabled.' : 'Browser notifications disabled.');
      return;
    }

    if (Notification.permission === 'denied') {
      setNotifPermission('denied');
      showToast('Notifications are blocked in your browser site settings.');
      return;
    }

    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === 'granted') {
        setDraftSettings((s) => ({ ...s, notificationsEnabled: true }));
        setSettings((s) => {
          const updated = { ...s, notificationsEnabled: true };
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
          } catch {
            // Ignore storage error
          }
          return updated;
        });
        showToast('Browser notifications enabled for simulated alerts.');
      } else {
        showToast('Notification permission was not granted.');
      }
    } catch {
      showToast('Could not request notification permission.');
    }
  };

  const handleSaveSettings = (e) => {
    e.preventDefault();
    const error = validateThresholds(draftSettings.warningThreshold, draftSettings.dangerThreshold);
    if (error) {
      showToast(error);
      return;
    }

    const updated = {
      ...draftSettings,
      warningThreshold: clampAdc(Number(draftSettings.warningThreshold)),
      dangerThreshold: clampAdc(Number(draftSettings.dangerThreshold)),
    };
    setSettings(updated);
    setDraftSettings(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage errors
    }
    logAlert(
      'system',
      'Demo Thresholds Updated',
      `Warning set to ${updated.warningThreshold} ADC and Danger set to ${updated.dangerThreshold} ADC (not certified safety limits).`,
      isConnected ? currentAdc : null
    );
    showToast('Settings saved locally and applied across dashboard');
  };

  const handleResetSettings = () => {
    const restored = { ...DEFAULT_SETTINGS };
    setSettings(restored);
    setDraftSettings(restored);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    showToast('Settings restored to default demo values');
  };

  // Filtered alert history
  const filteredAlerts = useMemo(() => {
    return alerts.filter((item) => {
      const matchesSeverity = alertFilter === 'all' || item.severity === alertFilter;
      const q = alertSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        String(item.adcValue ?? '').includes(q);
      return matchesSeverity && matchesSearch;
    });
  }, [alerts, alertFilter, alertSearch]);

  const alertCounts = useMemo(
    () => ({
      total: alerts.length,
      danger: alerts.filter((a) => a.severity === 'danger').length,
      warning: alerts.filter((a) => a.severity === 'warning').length,
    }),
    [alerts]
  );

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) || NAV_ITEMS[0];

  const handleNavClick = (pageId) => {
    setActivePage(pageId);
    setMobileMenuOpen(false);
  };

  const renderEventIcon = (severity) => {
    if (severity === 'danger') return <AlertOctagon size={15} />;
    if (severity === 'warning') return <AlertTriangle size={15} />;
    if (severity === 'normal') return <CheckCircle2 size={15} />;
    if (severity === 'offline') return <WifiOff size={15} />;
    return <Info size={15} />;
  };

  // -------------------------------------------------------------------------
  // Shared Feature Component: Smart Alert Panel
  // -------------------------------------------------------------------------
  const renderSmartAlertPanel = () => {
    const lastTime = currentReading ? currentReading.timeLabel : 'No reading yet';
    let headline = 'Environment Normal (Simulated Data)';
    let instructions =
      'Simulated raw ADC reading is within the demo normal band. No hazard detected in this simulation. Demo thresholds are not certified safety limits.';
    let icon = <ShieldCheck size={22} />;

    if (gasStatus === 'offline') {
      headline = 'ESP32 – Simulated Connection Offline';
      instructions =
        'Simulated telemetry stream is paused because the mock device is disconnected. No real hardware is attached. Reconnect to resume demo monitoring.';
      icon = <WifiOff size={22} />;
    } else if (gasStatus === 'warning') {
      headline = 'WARNING — Elevated Simulated Gas Reading';
      instructions =
        'Safety guidance (demo): Increase ventilation by opening windows or doors, avoid sparks or open flames, and inspect gas connections if this were a real event.';
      icon = <AlertTriangle size={22} />;
    } else if (gasStatus === 'danger') {
      headline = 'DANGER — Critical Simulated Gas Level Detected';
      instructions =
        'Safety guidance (demo): Do not use switches or flames, ventilate the area immediately, evacuate occupants, and contact emergency services in a real leak. GasGuard has no automatic gas-valve shutoff.';
      icon = <ShieldAlert size={22} />;
    }

    return (
      <section className={`smart-alert-panel status-${gasStatus}`} role="status">
        <div className="smart-alert-top">
          <div className="smart-alert-identity">
            <div className={`smart-alert-icon ${gasStatus}`}>{icon}</div>
            <div>
              <h2 className="smart-alert-title">{headline}</h2>
              <div className="smart-alert-meta">
                <span className={`badge ${gasStatus}`}>
                  <span className={`status-dot ${gasStatus}`} />
                  {statusLabel(gasStatus)}
                </span>
                <span className="mono">
                  Reading:{' '}
                  <strong style={{ color: '#f8fafc' }}>
                    {isConnected ? `${currentAdc} / 4095 ADC` : 'Unavailable'}
                  </strong>{' '}
                  (Simulated · Not PPM)
                </span>
                <span className="mono">
                  <Clock size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                  {lastTime}
                </span>
              </div>
            </div>
          </div>

          <div className="control-buttons">
            <button
              className="btn btn-sm"
              onClick={() => setSoundMuted((m) => !m)}
              title="Mute or unmute optional danger alarm sound"
            >
              {soundMuted || !settings.soundEnabled ? <VolumeX size={14} /> : <Volume2 size={14} />}
              {!settings.soundEnabled
                ? 'Sound Off'
                : soundMuted
                  ? 'Unmute Sound'
                  : 'Mute Sound'}
            </button>

            {gasStatus === 'danger' && (
              <button className="btn btn-normal btn-sm" onClick={() => simulateCondition('normal')}>
                <CheckCircle2 size={14} /> Return to Normal
              </button>
            )}

            {gasStatus === 'offline' && (
              <button className="btn btn-primary btn-sm" onClick={() => toggleConnection(false)}>
                <Wifi size={14} /> Reconnect
              </button>
            )}
          </div>
        </div>

        <div className="smart-alert-body">
          <div className="smart-alert-instructions">
            <strong>{gasStatus === 'normal' ? 'Note:' : 'Safety Instructions:'}</strong>{' '}
            {instructions}
          </div>
          <span className="badge offline">
            {isAlarmActive
              ? isSoundPlaying
                ? 'Alarm Active · Sound ON'
                : 'Alarm Active · Sound Muted'
              : gasStatus === 'offline'
                ? 'Alarm Standby'
                : 'Alarm Inactive'}
          </span>
        </div>
      </section>
    );
  };

  // -------------------------------------------------------------------------
  // Shared Feature Component: Timeframe Filter & CSV Bar for Sensor History
  // -------------------------------------------------------------------------
  const renderTimeframeControls = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <div className="time-range-group" role="group" aria-label="Sensor history timeframe">
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.id}
            className={`range-btn ${timeframe === tf.id ? 'active' : ''}`}
            onClick={() => setTimeframe(tf.id)}
            title={tf.title}
          >
            {tf.label}
          </button>
        ))}
      </div>
      <button
        className="btn btn-sm"
        onClick={handleExportReadingsCsv}
        disabled={chartReadings.length === 0}
        title="Download simulated readings in selected range as CSV"
      >
        <Download size={13} /> Export CSV
      </button>
    </div>
  );

  // -------------------------------------------------------------------------
  // Shared Feature Component: Demo Testing Centre
  // -------------------------------------------------------------------------
  const renderTestingCentre = () => (
    <section className="glass-card-static card-panel">
      <div className="card-header">
        <div>
          <h2 className="card-title">Demo Testing Centre</h2>
          <p className="card-desc">
            Run simulated test scenarios to verify status badges, smart alerts, sound, and history
            logging
          </p>
        </div>
        <div className="control-buttons">
          <button
            className="btn btn-sm"
            onClick={() => setIsStreamPaused((p) => !p)}
            disabled={!isConnected}
          >
            {isStreamPaused ? <Play size={13} /> : <Pause size={13} />}
            {isStreamPaused ? 'Resume Stream' : 'Pause Stream'}
          </button>
          <button className="btn btn-sm" onClick={resetDemo}>
            <RotateCcw size={13} /> Reset Demo
          </button>
        </div>
      </div>

      <div className="test-grid">
        <div className={`test-card ${isConnected && simMode === 'normal' ? 'active' : ''}`}>
          <div className="test-card-title">
            <span>Normal Test</span>
            <span className="status-dot normal" />
          </div>
          <div className="test-card-desc">
            Generates safe baseline raw ADC values and stops any active danger alarm sound.
          </div>
          <button
            className="btn btn-normal btn-sm"
            onClick={() => simulateCondition('normal', true)}
          >
            <CheckCircle2 size={13} /> Run Normal
          </button>
        </div>

        <div className={`test-card ${isConnected && simMode === 'warning' ? 'active' : ''}`}>
          <div className="test-card-title">
            <span>Warning Test</span>
            <span className="status-dot warning" />
          </div>
          <div className="test-card-desc">
            Pushes reading into the warning band ({settings.warningThreshold}–
            {settings.dangerThreshold - 1} ADC) and logs an event.
          </div>
          <button
            className="btn btn-warning btn-sm"
            onClick={() => simulateCondition('warning', true)}
          >
            <AlertTriangle size={13} /> Run Warning
          </button>
        </div>

        <div className={`test-card ${isConnected && simMode === 'danger' ? 'active' : ''}`}>
          <div className="test-card-title">
            <span>Danger Test</span>
            <span className="status-dot danger" />
          </div>
          <div className="test-card-desc">
            Triggers critical reading above {settings.dangerThreshold} ADC, Smart Alert Panel &amp;
            optional sound.
          </div>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => simulateCondition('danger', true)}
          >
            <AlertOctagon size={13} /> Run Danger
          </button>
        </div>

        <div className={`test-card ${!isConnected ? 'active' : ''}`}>
          <div className="test-card-title">
            <span>Disconnect Test</span>
            <span className="status-dot offline" />
          </div>
          <div className="test-card-desc">
            Simulates ESP32 link loss to test offline indicators, stopped stream, and reconnect flow.
          </div>
          <button
            className="btn btn-sm"
            onClick={() => toggleConnection(true)}
            disabled={isRefreshingDevice}
          >
            {isConnected ? <WifiOff size={13} /> : <Wifi size={13} />}
            {isConnected ? 'Run Disconnect' : 'Reconnect Device'}
          </button>
        </div>
      </div>

      {lastTestResult && (
        <div className="test-result-box">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <FlaskConical size={15} color="#38bdf8" />
            <strong style={{ color: '#f1f5f9' }}>Last Result ({lastTestResult.scenario}):</strong>
            <span style={{ color: '#cbd5e1' }}>{lastTestResult.detail}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className={`badge ${
                lastTestResult.status === 'blocked' ? 'warning' : lastTestResult.status
              }`}
            >
              {lastTestResult.status === 'blocked' ? 'Notice' : 'Executed'}
            </span>
            <span className="mono" style={{ fontSize: 11.5, color: '#64748b' }}>
              {lastTestResult.time}
            </span>
          </div>
        </div>
      )}
    </section>
  );

  // -------------------------------------------------------------------------
  // Page 1: Dashboard
  // -------------------------------------------------------------------------
  const renderDashboardPage = () => {
    const adcPercent = isConnected ? Math.round((currentAdc / MAX_ADC) * 100) : 0;
    const barColor =
      gasStatus === 'danger'
        ? '#ef4444'
        : gasStatus === 'warning'
          ? '#f59e0b'
          : gasStatus === 'normal'
            ? '#22c55e'
            : '#64748b';

    return (
      <>
        {renderSmartAlertPanel()}

        {/* KPI Cards Row */}
        <div className="kpi-grid">
          <div className={`glass-card kpi-card tone-${gasStatus}`}>
            <div className="kpi-top">
              <span className="kpi-label">Simulated Gas Reading</span>
              <span className={`kpi-icon ${gasStatus === 'offline' ? '' : gasStatus}`}>
                <Flame size={17} />
              </span>
            </div>
            <div className="kpi-value-row">
              <span className={`kpi-value mono ${gasStatus}`}>
                {isConnected ? currentAdc : '---'}
              </span>
              <span className="kpi-unit">/ 4095 ADC</span>
            </div>
            <div className="adc-bar-track" aria-hidden="true">
              <div
                className="adc-bar-fill"
                style={{ width: `${adcPercent}%`, backgroundColor: barColor }}
              />
              <span
                className="adc-bar-marker"
                style={{ left: `${(settings.warningThreshold / MAX_ADC) * 100}%` }}
                title={`Demo Warning Threshold: ${settings.warningThreshold} ADC`}
              />
              <span
                className="adc-bar-marker"
                style={{ left: `${(settings.dangerThreshold / MAX_ADC) * 100}%` }}
                title={`Demo Danger Threshold: ${settings.dangerThreshold} ADC`}
              />
            </div>
            <div className="kpi-footer">
              <span>{isConnected ? `${adcPercent}% scale · Not PPM` : 'No simulated signal'}</span>
              <span className="mono">
                {isConnected ? `${deltaAdc >= 0 ? '+' : ''}${deltaAdc} Δ` : 'SIMULATED'}
              </span>
            </div>
          </div>

          <div className={`glass-card kpi-card tone-${gasStatus}`}>
            <div className="kpi-top">
              <span className="kpi-label">Gas Status (Demo)</span>
              <span className={`kpi-icon ${gasStatus === 'offline' ? '' : gasStatus}`}>
                {gasStatus === 'danger' ? (
                  <AlertOctagon size={17} />
                ) : gasStatus === 'warning' ? (
                  <AlertTriangle size={17} />
                ) : gasStatus === 'normal' ? (
                  <ShieldCheck size={17} />
                ) : (
                  <WifiOff size={17} />
                )}
              </span>
            </div>
            <div className="kpi-value-row">
              <span className={`kpi-value ${gasStatus}`}>{statusLabel(gasStatus)}</span>
            </div>
            <div className="kpi-footer">
              <span className={`badge ${gasStatus}`}>
                <span className={`status-dot ${gasStatus}`} />
                {gasStatus === 'normal'
                  ? 'Safe Band'
                  : gasStatus === 'warning'
                    ? 'Elevated'
                    : gasStatus === 'danger'
                      ? 'Leak Alert'
                      : 'Unavailable'}
              </span>
              <span className="mono" style={{ fontSize: 11 }}>
                W:{settings.warningThreshold} / D:{settings.dangerThreshold}
              </span>
            </div>
          </div>

          <div className={`glass-card kpi-card ${isConnected ? 'tone-normal' : ''}`}>
            <div className="kpi-top">
              <span className="kpi-label">Device Connection</span>
              <span className={`kpi-icon ${isConnected ? 'normal' : ''}`}>
                {isConnected ? <Wifi size={17} /> : <WifiOff size={17} />}
              </span>
            </div>
            <div className="kpi-value-row">
              <span
                className={`kpi-value ${isConnected ? 'normal' : 'offline'}`}
                style={{ fontSize: 22 }}
              >
                {isConnected ? 'Simulated' : 'Offline'}
              </span>
            </div>
            <div className="kpi-footer">
              <span>
                {isConnected ? 'ESP32 – Simulated Connection' : 'ESP32 – Disconnected (Demo)'}
              </span>
              <span className="mono">{isConnected ? `${lastPingMs} ms` : '—'}</span>
            </div>
          </div>

          <div className={`glass-card kpi-card ${isAlarmActive ? 'tone-danger' : ''}`}>
            <div className="kpi-top">
              <span className="kpi-label">Alarm Status</span>
              <span className={`kpi-icon ${isAlarmActive ? 'danger' : 'accent'}`}>
                {isAlarmActive ? <Bell size={17} /> : <BellOff size={17} />}
              </span>
            </div>
            <div className="kpi-value-row">
              <span className={`kpi-value ${isAlarmActive ? 'danger' : ''}`}>
                {!isConnected ? 'Standby' : isAlarmActive ? 'Active' : 'Inactive'}
              </span>
            </div>
            <div className="kpi-footer">
              <span>
                {!isConnected
                  ? 'Waiting for link'
                  : isAlarmActive
                    ? isSoundPlaying
                      ? 'Alert sound ON'
                      : 'Alert sound muted'
                    : 'Monitoring only'}
              </span>
              <span className="mono">No Valve</span>
            </div>
          </div>
        </div>

        {/* Sensor History Chart + Recent Activity */}
        <div className="grid-dashboard">
          <section className="glass-card-static card-panel">
            <div className="card-header">
              <div>
                <h2 className="card-title">Sensor History (Simulated Raw ADC)</h2>
                <p className="card-desc">
                  {selectedTimeframeObj.title} ·{' '}
                  {isStreamPaused
                    ? 'Stream paused'
                    : isConnected
                      ? `Auto-updating every ${settings.sampleIntervalMs / 1000}s`
                      : 'Disconnected'}
                </p>
              </div>
              {renderTimeframeControls()}
            </div>

            <div className="chart-summary-row">
              <div className="chart-stat-pill">
                <span className="chart-stat-label">Window Min</span>
                <span className="chart-stat-val">{chartStats.min} ADC</span>
              </div>
              <div className="chart-stat-pill">
                <span className="chart-stat-label">Window Avg</span>
                <span className="chart-stat-val">{chartStats.avg} ADC</span>
              </div>
              <div className="chart-stat-pill">
                <span className="chart-stat-label">Window Max</span>
                <span className="chart-stat-val">{chartStats.max} ADC</span>
              </div>
              <div className="chart-stat-pill">
                <span className="chart-stat-label">Samples</span>
                <span className="chart-stat-val">{chartStats.count}</span>
              </div>
            </div>

            <SensorChart
              readings={chartReadings}
              warningThreshold={settings.warningThreshold}
              dangerThreshold={settings.dangerThreshold}
              isConnected={isConnected}
              timeframeLabel={timeframe}
              height={280}
            />
          </section>

          <section className="glass-card-static card-panel">
            <div className="card-header">
              <div>
                <h2 className="card-title">Recent Alert Activity</h2>
                <p className="card-desc">Latest simulated warning, danger &amp; system logs</p>
              </div>
              <button className="btn btn-sm" onClick={() => setActivePage('history')}>
                View All <ArrowRight size={13} />
              </button>
            </div>

            {alerts.length === 0 ? (
              <div className="state-panel" style={{ minHeight: 240 }}>
                <div className="state-icon">
                  <History size={20} />
                </div>
                <h4 className="state-title">No Recent Activity</h4>
                <p className="state-desc">
                  Run a test in the Demo Testing Centre below to record new simulated events.
                </p>
              </div>
            ) : (
              <div className="activity-list">
                {alerts.slice(0, 5).map((item) => (
                  <div className="activity-item" key={item.id}>
                    <div className={`activity-icon ${item.severity}`}>
                      {renderEventIcon(item.severity)}
                    </div>
                    <div className="activity-body">
                      <div className="activity-title">{item.title}</div>
                      <div className="activity-meta">
                        <span className="mono">{item.timestamp}</span>
                        {item.adcValue !== null && (
                          <span className="mono" style={{ color: '#cbd5e1' }}>
                            · {item.adcValue} ADC
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {renderTestingCentre()}
      </>
    );
  };

  // -------------------------------------------------------------------------
  // Page 2: Live Monitoring
  // -------------------------------------------------------------------------
  const renderLivePage = () => {
    const recentRows = [...readings].reverse().slice(0, 10);

    return (
      <>
        {renderSmartAlertPanel()}

        <div className="grid-live">
          {/* Left: Improved Gauge with Normal, Warning & Danger Zones */}
          <section className="glass-card-static card-panel">
            <div className="card-header">
              <div>
                <h2 className="card-title">Simulated Raw ADC Gauge</h2>
                <p className="card-desc">Color-coded zones from Settings (Not PPM)</p>
              </div>
              <span className={`badge ${gasStatus}`}>
                <span className={`status-dot ${gasStatus}`} />
                {statusLabel(gasStatus)}
              </span>
            </div>

            <AdcGauge
              value={currentAdc}
              warningThreshold={settings.warningThreshold}
              dangerThreshold={settings.dangerThreshold}
              isConnected={isConnected}
            />

            <div className="indicator-grid">
              <div className="indicator-tile">
                <span className="indicator-label">Device Link</span>
                <span className="indicator-value" style={{ fontSize: 11.5 }}>
                  <span className={`status-dot ${isConnected ? 'normal pulse' : 'offline'}`} />
                  {isConnected ? 'Simulated' : 'Offline'}
                </span>
              </div>
              <div className="indicator-tile">
                <span className="indicator-label">Alarm State</span>
                <span className="indicator-value">
                  <span className={`status-dot ${isAlarmActive ? 'danger' : 'offline'}`} />
                  {!isConnected ? 'Standby' : isAlarmActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="indicator-tile">
                <span className="indicator-label">Stream Status</span>
                <span className="indicator-value mono">
                  {isConnected && settings.autoStream && !isStreamPaused ? 'RUNNING' : 'PAUSED'}
                </span>
              </div>
              <div className="indicator-tile">
                <span className="indicator-label">Sample Rate</span>
                <span className="indicator-value mono">{settings.sampleIntervalMs / 1000}s</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 'auto', flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => setIsStreamPaused((p) => !p)}
                disabled={!isConnected}
              >
                {isStreamPaused ? <Play size={14} /> : <Pause size={14} />}
                {isStreamPaused ? 'Resume Stream' : 'Pause Stream'}
              </button>
              <button className="btn" onClick={() => setActivePage('settings')}>
                <SettingsIcon size={14} /> Thresholds
              </button>
            </div>
          </section>

          {/* Right: Live Trend Chart with Timeframe Filters */}
          <section className="glass-card-static card-panel">
            <div className="card-header">
              <div>
                <h2 className="card-title">Live Telemetry Waveform</h2>
                <p className="card-desc">
                  Simulated continuous raw ADC stream · Hover over points for details
                </p>
              </div>
              {renderTimeframeControls()}
            </div>

            <SensorChart
              readings={chartReadings}
              warningThreshold={settings.warningThreshold}
              dangerThreshold={settings.dangerThreshold}
              isConnected={isConnected}
              timeframeLabel={timeframe}
              height={320}
            />
          </section>
        </div>

        {/* Recent Samples Table */}
        <section className="glass-card-static card-panel">
          <div className="card-header">
            <div>
              <h2 className="card-title">Recent Simulated Samples</h2>
              <p className="card-desc">
                Last {recentRows.length} simulated raw ADC readings (0–4095 · Not PPM)
              </p>
            </div>
            <button
              className="btn btn-sm"
              onClick={handleExportReadingsCsv}
              disabled={chartReadings.length === 0}
            >
              <Download size={13} /> Export Readings CSV
            </button>
          </div>

          {!isConnected ? (
            <div className="state-panel" style={{ minHeight: 170 }}>
              <div className="state-icon">
                <WifiOff size={20} />
              </div>
              <h4 className="state-title">No Live Samples While Disconnected</h4>
              <p className="state-desc">
                Reconnect ESP32 – Simulated Connection to resume incoming simulated sample rows.
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Raw ADC (Not PPM)</th>
                    <th>Scale %</th>
                    <th>Status</th>
                    <th>Data Source</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRows.map((row) => {
                    const rowStatus = getGasStatus(
                      row.value,
                      settings.warningThreshold,
                      settings.dangerThreshold,
                      true
                    );
                    return (
                      <tr key={row.id}>
                        <td className="mono">{row.timeLabel}</td>
                        <td className="mono" style={{ color: '#f1f5f9', fontWeight: 600 }}>
                          {row.value} / 4095
                        </td>
                        <td className="mono">{Math.round((row.value / MAX_ADC) * 100)}%</td>
                        <td>
                          <span className={`badge ${rowStatus}`}>
                            <span className={`status-dot ${rowStatus}`} />
                            {statusLabel(rowStatus)}
                          </span>
                        </td>
                        <td>
                          <span className="badge offline">SIMULATED</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  };

  // -------------------------------------------------------------------------
  // Page 3: Alert History
  // -------------------------------------------------------------------------
  const renderHistoryPage = () => (
    <>
      <div className="grid-3">
        <div className="glass-card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Logged Events</span>
            <span className="kpi-icon accent">
              <History size={17} />
            </span>
          </div>
          <div className="kpi-value mono">{alertCounts.total}</div>
          <div className="kpi-footer">
            <span>All simulated &amp; system logs</span>
            <span className="mono">LOCAL</span>
          </div>
        </div>

        <div className="glass-card kpi-card tone-warning">
          <div className="kpi-top">
            <span className="kpi-label">Warning Events</span>
            <span className="kpi-icon warning">
              <AlertTriangle size={17} />
            </span>
          </div>
          <div className="kpi-value mono warning">{alertCounts.warning}</div>
          <div className="kpi-footer">
            <span>Above {settings.warningThreshold} ADC (demo)</span>
            <span className="badge warning">Warning</span>
          </div>
        </div>

        <div className="glass-card kpi-card tone-danger">
          <div className="kpi-top">
            <span className="kpi-label">Danger Events</span>
            <span className="kpi-icon danger">
              <AlertOctagon size={17} />
            </span>
          </div>
          <div className="kpi-value mono danger">{alertCounts.danger}</div>
          <div className="kpi-footer">
            <span>Above {settings.dangerThreshold} ADC (demo)</span>
            <span className="badge danger">Danger</span>
          </div>
        </div>
      </div>

      <section className="glass-card-static card-panel">
        <div className="card-header">
          <div>
            <h2 className="card-title">Event Log (Simulated History)</h2>
            <p className="card-desc">
              Export simulated alerts or readings as CSV for reports and project review
            </p>
          </div>
          <div className="control-buttons">
            <button
              className="btn btn-sm"
              onClick={handleExportAlertsCsv}
              disabled={alerts.length === 0}
            >
              <Download size={13} /> Export Alerts CSV
            </button>
            <button
              className="btn btn-sm"
              onClick={handleExportReadingsCsv}
              disabled={chartReadings.length === 0}
            >
              <Download size={13} /> Export Readings CSV
            </button>
            <button className="btn btn-sm" onClick={clearAlerts} disabled={alerts.length === 0}>
              <Trash2 size={13} /> Clear
            </button>
          </div>
        </div>

        <div className="filter-bar">
          <div className="filter-pills">
            {['all', 'danger', 'warning', 'normal', 'system', 'offline'].map((key) => (
              <button
                key={key}
                className={`pill-btn ${alertFilter === key ? 'active' : ''}`}
                onClick={() => setAlertFilter(key)}
              >
                {key.charAt(0).toUpperCase() + key.slice(1)}
              </button>
            ))}
          </div>

          <div className="search-input-wrap">
            <Search size={14} />
            <input
              type="text"
              className="search-input"
              placeholder="Search events or ADC..."
              value={alertSearch}
              onChange={(e) => setAlertSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="state-panel">
            <div className="state-icon">
              <History size={22} />
            </div>
            <h4 className="state-title">
              {alerts.length === 0 ? 'Alert History Is Empty' : 'No Matching Events Found'}
            </h4>
            <p className="state-desc">
              {alerts.length === 0
                ? 'Run Warning or Danger tests on the Dashboard to generate simulated alert entries.'
                : 'Try adjusting your filter pill or clearing the search query.'}
            </p>
            {(alertFilter !== 'all' || alertSearch) && (
              <button
                className="btn btn-sm"
                style={{ marginTop: 6 }}
                onClick={() => {
                  setAlertFilter('all');
                  setAlertSearch('');
                }}
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Event &amp; Details</th>
                  <th>Raw ADC (Not PPM)</th>
                  <th>Timestamp</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {filteredAlerts.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span className={`badge ${item.severity}`}>
                        {renderEventIcon(item.severity)}
                        {item.severity}
                      </span>
                    </td>
                    <td>
                      <div style={{ color: '#f1f5f9', fontWeight: 500 }}>{item.title}</div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                        {item.message}
                      </div>
                    </td>
                    <td className="mono" style={{ color: '#e2e8f0', whiteSpace: 'nowrap' }}>
                      {item.adcValue !== null ? `${item.adcValue} ADC` : '—'}
                    </td>
                    <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                      {item.timestamp}
                    </td>
                    <td>
                      <span className="badge offline">{item.source}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );

  // -------------------------------------------------------------------------
  // Page 4: Device Management & System Diagnostics
  // -------------------------------------------------------------------------
  const renderDevicesPage = () => {
    const streamStatusText = !isConnected
      ? 'Stopped (Offline)'
      : !settings.autoStream
        ? 'Manual Mode'
        : isStreamPaused
          ? 'Paused by User'
          : 'Running (Simulated)';

    const notifText =
      notifPermission === 'unsupported'
        ? 'Not Supported'
        : notifPermission === 'denied'
          ? 'Blocked by Browser'
          : settings.notificationsEnabled && notifPermission === 'granted'
            ? 'Enabled'
            : 'Disabled';

    return (
      <>
        <section className="glass-card-static card-panel">
          <div className="device-hero">
            <div className="device-hero-left">
              <div className={`device-avatar ${isConnected ? '' : 'offline'}`}>
                <Cpu size={26} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h2 className="card-title" style={{ fontSize: 18 }}>
                    GasGuard Node (ESP32-GG-01)
                  </h2>
                  <span className={`badge ${isConnected ? 'normal' : 'offline'}`}>
                    <span className={`status-dot ${isConnected ? 'normal pulse' : 'offline'}`} />
                    {isConnected ? 'ESP32 – Simulated Connection' : 'ESP32 – Disconnected (Demo)'}
                  </span>
                </div>
                <p className="card-desc" style={{ marginTop: 4 }}>
                  Browser-simulated microcontroller profile · No physical ESP32 hardware is attached
                </p>
              </div>
            </div>

            <div className="control-buttons">
              <button
                className="btn btn-sm"
                onClick={handleRefreshDevice}
                disabled={isRefreshingDevice}
              >
                <RefreshCw size={14} className={isRefreshingDevice ? 'spin-icon' : ''} />
                {isRefreshingDevice ? 'Checking...' : 'Refresh Diagnostics'}
              </button>
              <button
                className={`btn btn-sm ${isConnected ? 'btn-danger' : 'btn-normal'}`}
                onClick={() => toggleConnection(false)}
                disabled={isRefreshingDevice}
              >
                {isConnected ? <WifiOff size={14} /> : <Wifi size={14} />}
                {isConnected ? 'Disconnect (Demo)' : 'Reconnect (Demo)'}
              </button>
            </div>
          </div>
        </section>

        {isRefreshingDevice ? (
          <div className="glass-card-static state-panel" style={{ minHeight: 200 }}>
            <div className="spinner" />
            <h4 className="state-title">Refreshing System Diagnostics...</h4>
            <p className="state-desc">
              Updating simulated ESP32 connection status and local stream telemetry.
            </p>
          </div>
        ) : (
          <>
            {/* System Diagnostics Panel */}
            <section className="glass-card-static card-panel">
              <div className="card-header">
                <div>
                  <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <HeartPulse size={17} color="#38bdf8" />
                    System Diagnostics
                  </h3>
                  <p className="card-desc">
                    Clearly distinguishes simulated demo states from actual hardware connectivity
                  </p>
                </div>
                <span className="badge info">Local Browser Check</span>
              </div>

              <div className="diag-grid">
                <div className="diag-item">
                  <div className="diag-top">
                    <span className="diag-label">Gas Sensor Status</span>
                    <span className="diag-origin simulated">Simulated</span>
                  </div>
                  <div className="diag-value">
                    MQ-2 Profile · {statusLabel(gasStatus)}{' '}
                    {isConnected ? `(${currentAdc} ADC)` : ''}
                  </div>
                </div>

                <div className="diag-item">
                  <div className="diag-top">
                    <span className="diag-label">Simulated Device Connection</span>
                    <span className="diag-origin simulated">Simulated</span>
                  </div>
                  <div className="diag-value">
                    {isConnected ? 'ESP32 – Simulated Connection' : 'ESP32 – Disconnected (Demo)'}
                  </div>
                </div>

                <div className="diag-item">
                  <div className="diag-top">
                    <span className="diag-label">Data Stream Status</span>
                    <span className="diag-origin simulated">Simulated</span>
                  </div>
                  <div className="diag-value">{streamStatusText}</div>
                </div>

                <div className="diag-item">
                  <div className="diag-top">
                    <span className="diag-label">Last Reading Time</span>
                    <span className="diag-origin simulated">Simulated</span>
                  </div>
                  <div className="diag-value mono">
                    {currentReading ? formatDateTime(currentReading.timestamp) : 'None yet'}
                  </div>
                </div>

                <div className="diag-item">
                  <div className="diag-top">
                    <span className="diag-label">Physical ESP32 Hardware</span>
                    <span className="diag-origin hardware">Actual Hardware</span>
                  </div>
                  <div className="diag-value" style={{ color: '#cbd5e1' }}>
                    Not Connected (Demo Mode Active)
                  </div>
                </div>

                <div className="diag-item">
                  <div className="diag-top">
                    <span className="diag-label">Cloud / Firebase Backend</span>
                    <span className="diag-origin hardware">Actual Hardware</span>
                  </div>
                  <div className="diag-value" style={{ color: '#cbd5e1' }}>
                    Not Connected (Browser Storage Only)
                  </div>
                </div>

                <div className="diag-item">
                  <div className="diag-top">
                    <span className="diag-label">Alarm Audio Engine</span>
                    <span className="diag-origin simulated">Browser API</span>
                  </div>
                  <div className="diag-value">
                    {isSoundPlaying
                      ? 'Active (Beeping)'
                      : !settings.soundEnabled
                        ? 'Disabled in Settings'
                        : soundMuted
                          ? 'Muted'
                          : 'Standby (Ready)'}
                  </div>
                </div>

                <div className="diag-item">
                  <div className="diag-top">
                    <span className="diag-label">Browser Notifications</span>
                    <span className="diag-origin simulated">Browser API</span>
                  </div>
                  <div className="diag-value">{notifText}</div>
                </div>
              </div>
            </section>

            {/* Reference Specs */}
            <div className="grid-2">
              <section className="glass-card-static card-panel">
                <div>
                  <h3 className="card-title">Reference Hardware Profile (Planned)</h3>
                  <p className="card-desc">Target specifications for future ESP32 integration</p>
                </div>
                <div>
                  <div className="spec-row">
                    <span className="spec-key">Device ID</span>
                    <span className="spec-val mono">ESP32-GG-01 (Demo)</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Board / MCU</span>
                    <span className="spec-val">ESP32 DevKit V1</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Gas Sensor Module</span>
                    <span className="spec-val">MQ-2 Analog Sensor (Simulated)</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Analog Input Pin</span>
                    <span className="spec-val mono">GPIO 34 (ADC1_CH6)</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">ADC Range</span>
                    <span className="spec-val mono">0 – 4095 Raw ADC (Not PPM)</span>
                  </div>
                </div>
              </section>

              <section className="glass-card-static card-panel">
                <div>
                  <h3 className="card-title">Simulated Link Telemetry</h3>
                  <p className="card-desc">Synthetic link metrics for interface demonstration</p>
                </div>
                <div>
                  <div className="spec-row">
                    <span className="spec-key">Mock Wi-Fi Signal</span>
                    <span className="spec-val mono">
                      {isConnected ? '-54 dBm (Simulated)' : '—'}
                    </span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Mock Latency</span>
                    <span className="spec-val mono">
                      {isConnected ? `${lastPingMs} ms (Simulated)` : '—'}
                    </span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Demo Session Uptime</span>
                    <span className="spec-val mono">
                      {isConnected ? formatUptime(uptimeSeconds) : '00:00:00'}
                    </span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Stored Readings</span>
                    <span className="spec-val mono">{readings.length} samples (1h max)</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Firebase Status</span>
                    <span className="badge warning">
                      <CloudOff size={12} /> Not Connected
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </>
        )}
      </>
    );
  };

  // -------------------------------------------------------------------------
  // Page 5: Settings
  // -------------------------------------------------------------------------
  const renderSettingsPage = () => {
    const warnPct = Math.min(100, Math.max(0, (draftSettings.warningThreshold / MAX_ADC) * 100));
    const dangerPct = Math.min(100, Math.max(warnPct, (draftSettings.dangerThreshold / MAX_ADC) * 100));

    return (
      <form
        onSubmit={handleSaveSettings}
        style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
      >
        <div className="grid-2">
          {/* Threshold Settings */}
          <section className="glass-card-static card-panel">
            <div>
              <h2 className="card-title">Demo ADC Thresholds</h2>
              <p className="card-desc">
                Configure raw ADC levels (0–4095) used across charts, gauge, and smart alerts
              </p>
            </div>

            <div className="setting-group">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Warning Threshold (Amber)</div>
                  <div className="setting-hint">
                    Simulated readings at or above this value trigger Warning
                  </div>
                </div>
                <input
                  type="number"
                  className="num-input"
                  min="100"
                  max="3900"
                  value={draftSettings.warningThreshold}
                  onChange={(e) =>
                    setDraftSettings((s) => ({
                      ...s,
                      warningThreshold: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <input
                type="range"
                className="range-slider warning"
                min="100"
                max="3500"
                step="10"
                value={Math.min(3500, Math.max(100, draftSettings.warningThreshold || 100))}
                onChange={(e) =>
                  setDraftSettings((s) => ({
                    ...s,
                    warningThreshold: Number(e.target.value),
                  }))
                }
              />
            </div>

            <div className="setting-group">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Danger Threshold (Red)</div>
                  <div className="setting-hint">
                    Must be greater than Warning threshold (activates alarm)
                  </div>
                </div>
                <input
                  type="number"
                  className="num-input"
                  min="200"
                  max="4000"
                  value={draftSettings.dangerThreshold}
                  onChange={(e) =>
                    setDraftSettings((s) => ({
                      ...s,
                      dangerThreshold: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <input
                type="range"
                className="range-slider danger"
                min="200"
                max="4000"
                step="10"
                value={Math.min(4000, Math.max(200, draftSettings.dangerThreshold || 200))}
                onChange={(e) =>
                  setDraftSettings((s) => ({
                    ...s,
                    dangerThreshold: Number(e.target.value),
                  }))
                }
              />
            </div>

            {thresholdError && (
              <div className="validation-error" role="alert">
                <AlertOctagon size={15} style={{ flexShrink: 0 }} />
                <span>{thresholdError}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                Raw ADC Zone Preview (0–4095 · Not PPM)
              </div>
              <div className="threshold-preview">
                <div style={{ width: `${warnPct}%`, background: 'rgba(34,197,94,0.75)' }} />
                <div
                  style={{
                    width: `${Math.max(0, dangerPct - warnPct)}%`,
                    background: 'rgba(245,158,11,0.82)',
                  }}
                />
                <div
                  style={{
                    width: `${Math.max(0, 100 - dangerPct)}%`,
                    background: 'rgba(239,68,68,0.85)',
                  }}
                />
              </div>
              <div
                className="mono"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 11,
                  color: '#64748b',
                }}
              >
                <span>0–{Math.max(0, draftSettings.warningThreshold - 1)} Normal</span>
                <span>
                  {draftSettings.warningThreshold}–{Math.max(0, draftSettings.dangerThreshold - 1)}{' '}
                  Warning
                </span>
                <span>{draftSettings.dangerThreshold}–4095 Danger</span>
              </div>
            </div>
          </section>

          {/* Stream, Sound & Notification Preferences */}
          <section className="glass-card-static card-panel">
            <div>
              <h2 className="card-title">Alerts, Sound &amp; Stream</h2>
              <p className="card-desc">
                Control optional alarm sound, browser notifications, and simulation speed
              </p>
            </div>

            <div className="setting-group">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Auto-Generate Demo Readings</div>
                  <div className="setting-hint">Continuously append simulated ADC samples</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${draftSettings.autoStream ? 'on' : ''}`}
                  onClick={() => setDraftSettings((s) => ({ ...s, autoStream: !s.autoStream }))}
                  aria-label="Toggle auto-generate demo readings"
                >
                  <span className="toggle-knob" />
                </button>
              </div>
            </div>

            <div className="setting-group">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Simulation Update Interval</div>
                  <div className="setting-hint">Delay between generated raw ADC points</div>
                </div>
                <select
                  className="select-input mono"
                  value={draftSettings.sampleIntervalMs}
                  onChange={(e) =>
                    setDraftSettings((s) => ({
                      ...s,
                      sampleIntervalMs: Number(e.target.value),
                    }))
                  }
                >
                  <option value={1500}>1.5s</option>
                  <option value={2000}>2.0s</option>
                  <option value={3000}>3.0s</option>
                  <option value={5000}>5.0s</option>
                </select>
              </div>
            </div>

            <div className="setting-group">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Optional Danger Alarm Sound</div>
                  <div className="setting-hint">
                    Plays a soft beep during simulated danger (stops when normal)
                  </div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${draftSettings.soundEnabled ? 'on' : ''}`}
                  onClick={() =>
                    setDraftSettings((s) => ({ ...s, soundEnabled: !s.soundEnabled }))
                  }
                  aria-label="Toggle optional danger alarm sound"
                >
                  <span className="toggle-knob" />
                </button>
              </div>
            </div>

            <div className="setting-group">
              <div className="setting-row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="setting-label">Browser Notifications</div>
                  <div className="setting-hint">
                    Permission is requested only when you click enable. Status:{' '}
                    <strong style={{ color: '#cbd5e1' }}>
                      {notifPermission === 'unsupported'
                        ? 'Unsupported'
                        : notifPermission === 'denied'
                          ? 'Blocked'
                          : draftSettings.notificationsEnabled && notifPermission === 'granted'
                            ? 'Enabled'
                            : 'Disabled'}
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleEnableNotifications}
                  disabled={notifPermission === 'unsupported' || notifPermission === 'denied'}
                >
                  <BellRing size={13} />
                  {draftSettings.notificationsEnabled && notifPermission === 'granted'
                    ? 'Disable'
                    : 'Enable Notifications'}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 'auto', flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={Boolean(thresholdError)}
              >
                <Save size={14} /> Save &amp; Apply Settings
              </button>
              <button type="button" className="btn" onClick={handleResetSettings}>
                <RotateCcw size={14} /> Defaults
              </button>
            </div>
          </section>
        </div>

        <div className="notice-box">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Not Certified Safety Limits:</strong> Raw ADC values (0–4095) are not calibrated
            PPM measurements, and the thresholds above are for demo visualization only. They are{' '}
            <strong>not certified safety limits</strong>. Settings are stored locally in your
            browser; no real ESP32, Firebase, or gas-valve hardware is controlled.
          </div>
        </div>
      </form>
    );
  };

  // -------------------------------------------------------------------------
  // Page 6: About Project
  // -------------------------------------------------------------------------
  const renderAboutPage = () => (
    <>
      <section className="glass-card-static card-panel">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div className="brand-mark" style={{ width: 52, height: 52 }}>
            <Flame size={26} />
          </div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 className="card-title" style={{ fontSize: 20 }}>
                GasGuard — Smart Gas Leakage Detection &amp; Monitoring System
              </h2>
              <span className="badge warning">Demo Mode – Simulated Data</span>
            </div>
            <p style={{ color: '#94a3b8', marginTop: 8, lineHeight: 1.65, maxWidth: 820 }}>
              GasGuard is an IoT monitoring dashboard prototype built to visualize raw analog gas
              sensor readings (0–4095 ADC), classify Normal, Warning, and Danger demo states, log
              alerts, and export history as CSV. This version runs entirely in the browser using
              simulated data — no real ESP32 or Firebase backend is connected yet.
            </p>
          </div>
        </div>
      </section>

      <section className="glass-card-static card-panel">
        <div>
          <h3 className="card-title">How the GasGuard System Works</h3>
          <p className="card-desc">Conceptual pipeline from gas sensing to browser alerts</p>
        </div>

        <div className="arch-grid">
          <div className="arch-step">
            <span className="arch-step-num">STEP 01</span>
            <div className="kpi-icon warning">
              <Flame size={17} />
            </div>
            <div className="arch-step-title">MQ Gas Sensor (Planned)</div>
            <div className="arch-step-desc">
              Detects relative gas changes and produces an analog voltage signal (not calibrated
              PPM).
            </div>
          </div>

          <div className="arch-step">
            <span className="arch-step-num">STEP 02</span>
            <div className="kpi-icon accent">
              <Cpu size={17} />
            </div>
            <div className="arch-step-title">ESP32 ADC (Simulated)</div>
            <div className="arch-step-desc">
              Converts analog voltage into a 12-bit raw ADC integer between 0 and 4095.
            </div>
          </div>

          <div className="arch-step">
            <span className="arch-step-num">STEP 03</span>
            <div className="kpi-icon">
              <Database size={17} />
            </div>
            <div className="arch-step-title">Firebase (Not Connected)</div>
            <div className="arch-step-desc">
              Planned future cloud storage for syncing live readings and alerts across devices.
            </div>
          </div>

          <div className="arch-step">
            <span className="arch-step-num">STEP 04</span>
            <div className="kpi-icon normal">
              <Gauge size={17} />
            </div>
            <div className="arch-step-title">GasGuard Dashboard</div>
            <div className="arch-step-desc">
              Shows charts, Smart Alert Panel, diagnostics, sound/notifications, and CSV export.
            </div>
          </div>
        </div>
      </section>

      <div className="grid-2">
        <section className="glass-card-static card-panel">
          <div>
            <h3 className="card-title">Current Demo Thresholds</h3>
            <p className="card-desc">
              Configured on Settings (not certified safety limits; raw ADC only)
            </p>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Raw ADC Range</th>
                  <th>Dashboard Behavior</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <span className="badge normal">Normal</span>
                  </td>
                  <td className="mono">0 – {Math.max(0, settings.warningThreshold - 1)}</td>
                  <td>Safe band · Alarm inactive</td>
                </tr>
                <tr>
                  <td>
                    <span className="badge warning">Warning</span>
                  </td>
                  <td className="mono">
                    {settings.warningThreshold} – {Math.max(0, settings.dangerThreshold - 1)}
                  </td>
                  <td>Amber Smart Alert &amp; log entry</td>
                </tr>
                <tr>
                  <td>
                    <span className="badge danger">Danger</span>
                  </td>
                  <td className="mono">{settings.dangerThreshold} – 4095</td>
                  <td>Red Alert Panel &amp; optional sound</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="glass-card-static card-panel">
          <div>
            <h3 className="card-title">Technology &amp; Safety Scope</h3>
            <p className="card-desc">Lightweight React + Vite frontend with zero bloat</p>
          </div>
          <div className="chip-list">
            <span className="tech-chip">React 19</span>
            <span className="tech-chip">Vite</span>
            <span className="tech-chip">JavaScript (JSX)</span>
            <span className="tech-chip">CSS Glassmorphism</span>
            <span className="tech-chip">Custom SVG Charts</span>
            <span className="tech-chip">Web Audio API</span>
            <span className="tech-chip">Notifications API</span>
            <span className="tech-chip">CSV Blob Export</span>
          </div>
          <div className="notice-box" style={{ marginTop: 'auto' }}>
            <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Safety Scope:</strong> GasGuard is for monitoring and alerting demonstration
              only. Raw ADC readings are never actual PPM, demo thresholds are not certified safety
              limits, and no automatic gas-valve shutoff or gas-control functionality exists.
            </div>
          </div>
        </section>
      </div>
    </>
  );

  // Page router helper
  const renderActivePage = () => {
    if (isLoading) {
      return (
        <div className="skeleton-screen">
          <div className="skeleton-box" style={{ height: 94 }} />
          <div className="kpi-grid">
            <div className="skeleton-box" style={{ height: 150 }} />
            <div className="skeleton-box" style={{ height: 150 }} />
            <div className="skeleton-box" style={{ height: 150 }} />
            <div className="skeleton-box" style={{ height: 150 }} />
          </div>
          <div className="skeleton-box" style={{ height: 320 }} />
        </div>
      );
    }

    switch (activePage) {
      case 'live':
        return renderLivePage();
      case 'history':
        return renderHistoryPage();
      case 'devices':
        return renderDevicesPage();
      case 'settings':
        return renderSettingsPage();
      case 'about':
        return renderAboutPage();
      case 'dashboard':
      default:
        return renderDashboardPage();
    }
  };

  return (
    <>
      <div
        className={`app-backdrop ${
          gasStatus === 'danger' ? 'state-danger' : gasStatus === 'warning' ? 'state-warning' : ''
        }`}
      />

      <div className="app-shell">
        <div
          className={`mobile-scrim ${mobileMenuOpen ? 'open' : ''}`}
          onClick={() => setMobileMenuOpen(false)}
        />

        {/* Collapsible Glass Sidebar */}
        <aside
          className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${
            mobileMenuOpen ? 'mobile-open' : ''
          }`}
        >
          <div className="sidebar-brand">
            <div className="brand-mark">
              <Flame size={21} />
            </div>
            <div className="brand-text">
              <div className="brand-title">GasGuard</div>
              <div className="brand-sub">IoT Gas Monitor</div>
            </div>
            <button
              className="sidebar-close-mobile"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
            >
              <X size={16} />
            </button>
          </div>

          <nav className="sidebar-nav" aria-label="Primary navigation">
            <div className="nav-section-label">Monitoring</div>
            {NAV_ITEMS.slice(0, 3).map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => handleNavClick(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                >
                  <span className="nav-icon">
                    <Icon size={18} />
                  </span>
                  <span className="nav-label">{item.label}</span>
                  {item.id === 'history' && alertCounts.danger > 0 && (
                    <span className="nav-badge">{alertCounts.danger}</span>
                  )}
                </button>
              );
            })}

            <div className="nav-section-label" style={{ marginTop: 10 }}>
              System
            </div>
            {NAV_ITEMS.slice(3).map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => handleNavClick(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                >
                  <span className="nav-icon">
                    <Icon size={18} />
                  </span>
                  <span className="nav-label">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="sidebar-footer">
            <div className="sidebar-node-card">
              <span className={`status-dot ${isConnected ? 'normal pulse' : 'offline'}`} />
              <div className="sidebar-node-details">
                <div className="node-name">ESP32-GG-01</div>
                <div className="node-meta">
                  {isConnected ? 'Simulated Connection' : 'Disconnected · Demo'}
                </div>
              </div>
            </div>

            <button
              className="collapse-btn"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
              {!sidebarCollapsed && <span>Collapse Sidebar</span>}
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className={`main-area ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
          <header className="topbar">
            <div className="topbar-left">
              <button
                className="mobile-menu-btn"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
              >
                <Menu size={18} />
              </button>
              <div className="page-heading">
                <h1 className="page-title">{currentNav.label}</h1>
                <p className="page-subtitle">{currentNav.subtitle}</p>
              </div>
            </div>

            <div className="topbar-right">
              <span className="demo-pill" title="All readings are locally simulated raw ADC values">
                <span className="demo-pill-dot" />
                DEMO MODE – SIMULATED DATA
              </span>
              <span className={`connection-chip ${isConnected ? 'online' : 'offline'}`}>
                <span className={`status-dot ${isConnected ? 'normal' : 'offline'}`} />
                {isConnected ? 'ESP32 – Simulated Connection' : 'ESP32 – Disconnected'}
              </span>
            </div>
          </header>

          <main className="content" key={activePage}>
            {renderActivePage()}
          </main>
        </div>
      </div>

      {toastMessage && (
        <div className="toast" role="status">
          <Clock size={15} color="#38bdf8" />
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}
