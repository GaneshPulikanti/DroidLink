import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BatteryCharging,
  Bluetooth,
  Check,
  Copy,
  Delete,
  Download,
  MessageSquare,
  Mic,
  MicOff,
  MonitorSmartphone,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  QrCode,
  RefreshCw,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

const DEMO_MESSAGES = [
  {
    id: 'm1',
    address: 'VK-HDFCBK',
    contactName: 'HDFC Bank',
    body: 'Your OTP for login is 482913. Do not share this code with anyone.',
    date: Date.now() - 4 * 60 * 1000,
    type: 'inbox',
    read: false,
    otpCode: '482913',
  },
  {
    id: 'm2',
    address: '+919876543210',
    contactName: 'Mom',
    body: 'Did you reach home? Call when free.',
    date: Date.now() - 28 * 60 * 1000,
    type: 'inbox',
    read: true,
  },
  {
    id: 'm3',
    address: '+919876543210',
    contactName: 'Mom',
    body: 'Just got back, will call in 10 mins!',
    date: Date.now() - 25 * 60 * 1000,
    type: 'sent',
    read: true,
  },
];

const DEMO_NOTIFS = [
  {
    key: 'n1',
    appName: 'WhatsApp',
    packageName: 'com.whatsapp',
    title: 'Arjun',
    text: 'Are we pushing the React project tonight?',
    time: Date.now() - 3 * 60 * 1000,
  },
  {
    key: 'n2',
    appName: 'Gmail',
    packageName: 'com.google.android.gm',
    title: 'GitHub',
    text: 'New sign-in detected on macOS.',
    time: Date.now() - 18 * 60 * 1000,
  },
];

const DEMO_SIMS = [
  { slotIndex: 0, subscriptionId: 1, displayName: 'SIM 1', carrierName: 'Jio 5G', number: '+91 98765 00001' },
  { slotIndex: 1, subscriptionId: 2, displayName: 'SIM 2', carrierName: 'Airtel', number: '+91 98765 00002' },
];

const DEMO_CALLS = [
  {
    id: 'c1',
    number: '+919876543210',
    contactName: 'Mom',
    type: 'incoming',
    date: Date.now() - 35 * 60 * 1000,
    duration: 142,
  },
  {
    id: 'c2',
    number: '+919123456789',
    contactName: 'Arjun',
    type: 'missed',
    date: Date.now() - 95 * 60 * 1000,
    duration: 0,
  },
  {
    id: 'c3',
    number: '+919988776655',
    contactName: 'Delivery',
    type: 'outgoing',
    date: Date.now() - 180 * 60 * 1000,
    duration: 48,
  },
];

function formatTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDuration(sec) {
  if (!sec) return '0s';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}m ${s}s` : `${s}s`;
}

const TABS = [
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'calls', label: 'Calls & Dialer', icon: Phone },
  { id: 'screen', label: 'Screen Control', icon: MonitorSmartphone },
  { id: 'pair', label: 'Pair Phone', icon: QrCode },
];

// Guard so we never auto-redirect the user's tab more than once per launch
let didInitialRoute = false;

export default function App() {
  const api = window.connectAPI;

  const [tab, setTab] = useState('pair');
  const [connected, setConnected] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const demoModeRef = useRef(false);
  useEffect(() => {
    demoModeRef.current = demoMode;
  }, [demoMode]);
  const [clientInfo, setClientInfo] = useState(null);
  const [pairing, setPairing] = useState(null);
  const [selectedHost, setSelectedHost] = useState('');
  const [deviceStatus, setDeviceStatus] = useState({
    deviceName: 'No phone paired',
    batteryLevel: 0,
    isCharging: false,
    networkType: 'Offline',
  });

  const [messages, setMessages] = useState([]);
  const [selectedAddress, setSelectedAddress] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [draft, setDraft] = useState('');

  const [notifications, setNotifications] = useState([]);
  const [calls, setCalls] = useState([]);
  const [sims, setSims] = useState([]);
  const [simPicker, setSimPicker] = useState(null); // { number, contactName }
  const [callState, setCallState] = useState({ state: 'idle', number: '', contactName: '' });
  const [callAudioRoute, setCallAudioRoute] = useState('earpiece');
  const [callMuted, setCallMuted] = useState(false);
  const [dialNumber, setDialNumber] = useState('');

  const [tools, setTools] = useState({ adb: false, scrcpy: false });
  const [adbEndpoint, setAdbEndpoint] = useState('');
  const [adbPairEndpoint, setAdbPairEndpoint] = useState('');
  const [adbPairCode, setAdbPairCode] = useState('');
  const [adbStatus, setAdbStatus] = useState('');
  const [adbPairStatus, setAdbPairStatus] = useState('');
  const [adbDiscovered, setAdbDiscovered] = useState([]);
  const [adbDevices, setAdbDevices] = useState([]);
  const [turnScreenOff, setTurnScreenOff] = useState(true);
  const [scrcpyRunning, setScrcpyRunning] = useState(false);

  // Native MediaProjection screen mirroring (no Developer Options / no adb)
  const [mirrorActive, setMirrorActive] = useState(false);
  const [mirrorTouchEnabled, setMirrorTouchEnabled] = useState(false);
  const [mirrorFrame, setMirrorFrame] = useState('');
  const [mirrorMeta, setMirrorMeta] = useState({ width: 0, height: 0, fps: 0 });
  const dragStartRef = useRef(null);

  const [toast, setToast] = useState('');
  const [copiedOtp, setCopiedOtp] = useState('');

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  };

  useEffect(() => {
    if (!api) return;

    api.getStatus().then((s) => {
      setConnected(s.connected);
      setClientInfo(s.clientInfo);
      setPairing(s.pairing);
      setScrcpyRunning(Boolean(s.scrcpyRunning));
      if (s.connected && s.clientInfo?.deviceName) {
        setDeviceStatus((prev) => ({ ...prev, deviceName: s.clientInfo.deviceName }));
        if (!didInitialRoute) {
          didInitialRoute = true;
          setTab('messages');
        }
      }
    });

    api.checkTools().then(setTools);

    const offStatus = api.onStatus((s) => {
      setConnected(s.connected);
      setClientInfo(s.clientInfo);
      setPairing(s.pairing);
      if (s.connected) {
        setDemoMode(false);
        setDeviceStatus((prev) => ({
          ...prev,
          deviceName: s.clientInfo?.deviceName || 'Android Phone',
        }));
        notify(`Connected to ${s.clientInfo?.deviceName || 'Android Phone'}`);
      } else if (!demoModeRef.current) {
        notify('Phone disconnected');
      }
    });

    const offScrcpy = api.onScrcpy((s) => {
      setScrcpyRunning(Boolean(s.running));
      if (s.error) notify(`scrcpy error: ${s.error}`);
    });

    const offEvent = api.onEvent((evt) => {
      const { type, payload } = evt;
      switch (type) {
        case 'device_status':
          setDeviceStatus((prev) => ({ ...prev, ...payload }));
          if (Array.isArray(payload.sims)) {
            setSims(payload.sims);
          }
          break;
        case 'sim_list':
          if (Array.isArray(payload.sims)) {
            setSims(payload.sims);
          }
          break;
        case 'sms_list':
          if (Array.isArray(payload.messages)) {
            setMessages(payload.messages);
          }
          break;
        case 'sms_received':
          setMessages((prev) => [
            { ...payload, type: 'inbox', read: false },
            ...prev.filter((m) => m.id !== payload.id),
          ]);
          break;
        case 'sms_sent_ack':
          notify(payload.success ? 'SMS sent via SIM' : `SMS failed: ${payload.error || 'error'}`);
          break;
        case 'notification_posted':
          setNotifications((prev) => [payload, ...prev.filter((n) => n.key !== payload.key)].slice(0, 100));
          break;
        case 'notification_removed':
          setNotifications((prev) => prev.filter((n) => n.key !== payload.key));
          break;
        case 'call_state':
          setCallState(payload);
          if (payload.state === 'idle') {
            setCallAudioRoute('earpiece');
            setCallMuted(false);
          }
          break;
        case 'call_audio_state':
          if (payload.route) setCallAudioRoute(payload.route);
          if (typeof payload.muted === 'boolean') setCallMuted(payload.muted);
          break;
        case 'call_log':
          if (Array.isArray(payload.calls)) {
            setCalls(payload.calls);
          }
          break;
        case 'screen_status':
          setMirrorActive(Boolean(payload.active));
          if (typeof payload.touchEnabled === 'boolean') {
            setMirrorTouchEnabled(payload.touchEnabled);
          }
          if (!payload.active) {
            setMirrorMeta((prev) => ({ ...prev, fps: 0 }));
            if (payload.reason === 'canceled' || payload.reason === 'permission_denied') {
              notify('Screen share canceled on phone');
            }
          }
          break;
        case 'screen_frame':
          if (payload.jpeg) {
            setMirrorActive(true);
            setMirrorFrame(`data:image/jpeg;base64,${payload.jpeg}`);
            setMirrorMeta({
              width: payload.width || 0,
              height: payload.height || 0,
              fps: payload.fps || 0,
            });
          }
          break;
        case 'action_ack':
          if (!payload.success) notify(`Action failed: ${payload.error || payload.action}`);
          break;
        case 'server_error':
          notify(`Server error: ${payload.message}`);
          break;
        default:
          break;
      }
    });

    return () => {
      offStatus();
      offScrcpy();
      offEvent();
    };
  }, [api]);

  const threads = useMemo(() => {
    const map = new Map();
    for (const msg of messages) {
      const key = msg.address || 'Unknown';
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          address: key,
          contactName: msg.contactName || key,
          items: [msg],
          latest: msg,
        });
      } else {
        existing.items.push(msg);
        if ((msg.date || 0) >= (existing.latest.date || 0)) {
          existing.latest = msg;
        }
      }
    }
    return [...map.values()]
      .map((t) => ({ ...t, items: [...t.items].sort((a, b) => (a.date || 0) - (b.date || 0)) }))
      .sort((a, b) => (b.latest.date || 0) - (a.latest.date || 0));
  }, [messages]);

  const activeThread = threads.find((t) => t.address === selectedAddress) || threads[0] || null;
  const activeAddress = activeThread?.address || selectedAddress;

  const isLive = connected || demoMode;

  const enableDemo = () => {
    setDemoMode(true);
    setDeviceStatus({
      deviceName: 'OPPO F19 Pro (Demo)',
      batteryLevel: 78,
      isCharging: true,
      networkType: '5G / Wi-Fi',
    });
    setMessages(DEMO_MESSAGES);
    setNotifications(DEMO_NOTIFS);
    setCalls(DEMO_CALLS);
    setSims(DEMO_SIMS);
    setSelectedAddress('VK-HDFCBK');
    setTab('messages');
    notify('Demo mode enabled — exploring sample data');
  };

  const handleCopy = async (text) => {
    if (api) {
      await api.copyText(text);
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
    }
    setCopiedOtp(text);
    notify(`Copied ${text}`);
    setTimeout(() => setCopiedOtp(''), 2000);
  };

  const handleSendSms = async (e) => {
    e.preventDefault();
    const target = activeAddress.trim();
    const text = draft.trim();
    if (!target || !text) return;

    const tempMsg = {
      id: `local-${Date.now()}`,
      address: target,
      contactName: activeThread?.contactName || target,
      body: text,
      date: Date.now(),
      type: 'sent',
      read: true,
    };
    setMessages((prev) => [...prev, tempMsg]);
    setDraft('');

    if (demoMode && !connected) {
      notify('Demo mode: SMS queued locally');
      return;
    }

    const res = await api.sendCommand('send_sms', {
      requestId: tempMsg.id,
      address: target,
      body: text,
    });
    if (!res.ok) notify(res.error);
  };

  const handleStartNewThread = (e) => {
    e.preventDefault();
    const addr = newNumber.trim();
    if (!addr) return;
    setSelectedAddress(addr);
    if (!messages.some((m) => m.address === addr)) {
      setMessages((prev) => [
        { id: `init-${Date.now()}`, address: addr, body: 'New conversation started', date: Date.now(), type: 'sent', read: true },
        ...prev,
      ]);
    }
    setNewNumber('');
  };

  const executePlaceCall = async (number, contactName = '', sim = null) => {
    setSimPicker(null);
    if (demoMode && !connected) {
      setCallState({
        state: 'offhook',
        number,
        contactName: contactName || 'Simulated Call',
      });
      const simLabel = sim ? ` (SIM ${sim.slotIndex + 1} · ${sim.carrierName})` : '';
      notify(`Demo: Calling ${contactName || number}${simLabel}`);
      return;
    }
    const payload = { number };
    if (sim) {
      payload.simSlot = sim.slotIndex;
      payload.subscriptionId = sim.subscriptionId;
    }
    const res = await api.sendCommand('place_call', payload);
    const simLabel = sim ? ` via SIM ${sim.slotIndex + 1} (${sim.carrierName})` : ' via SIM';
    notify(res.ok ? `Calling ${contactName || number}${simLabel}...` : res.error);
  };

  const handlePlaceCall = async (num, contactName = '') => {
    const number = (num ?? dialNumber).trim();
    if (!number) return;
    // Ask which SIM to use when 2 (or more) SIMs are active on the phone
    if (sims.length > 1) {
      setSimPicker({ number, contactName });
      return;
    }
    await executePlaceCall(number, contactName, sims[0] || null);
  };

  const handleCallAction = async (action) => {
    if (demoMode && !connected) {
      setCallState({ state: 'idle', number: '', contactName: '' });
      notify(`Demo: Call ${action}`);
      return;
    }
    const res = await api.sendCommand('call_action', { action });
    if (!res.ok) notify(res.error);
  };

  const handleCallAudio = async (route) => {
    if (route === 'mute' || route === 'unmute') {
      setCallMuted(route === 'mute');
    } else {
      setCallAudioRoute(route);
    }
    if (demoMode && !connected) {
      notify(`Demo: Audio → ${route}`);
      return;
    }
    const res = await api.sendCommand('call_audio', { route });
    if (!res.ok) notify(res.error);
  };

  const handleDismissNotif = async (key) => {
    setNotifications((prev) => prev.filter((n) => n.key !== key));
    if (connected) await api.sendCommand('dismiss_notification', { key });
  };

  const handleSync = async () => {
    if (!connected) {
      notify('Connect your phone first');
      return;
    }
    await api.sendCommand('request_sync', {});
    notify('Requested sync from phone');
  };

  const handleRotateToken = async () => {
    if (!api) return;
    const next = await api.rotateToken();
    setPairing(next);
    notify('Generated new pairing QR code');
  };

  const handleAdbDiscover = async () => {
    if (!api) return;
    setAdbStatus('Scanning local Wi-Fi...');
    const res = await api.adbDiscover();
    setAdbDiscovered(res.discovered || []);
    setAdbDevices(res.devices || []);
    const connectFound = (res.discovered || []).find((d) => d.kind === 'connect');
    const pairFound = (res.discovered || []).find((d) => d.kind === 'pairing');
    if (connectFound) setAdbEndpoint(connectFound.endpoint);
    if (pairFound) setAdbPairEndpoint(pairFound.endpoint);
    const online = (res.devices || []).filter((d) => d.state === 'device').length;
    setAdbStatus(
      online > 0
        ? `${online} device connection(s) active`
        : connectFound
          ? `Found phone at ${connectFound.endpoint}`
          : 'No Wireless Debugging phones found yet — enable it on your phone.'
    );
  };

  const handleAdbPair = async (e) => {
    e.preventDefault();
    if (!adbPairEndpoint.trim() || !adbPairCode.trim()) return;
    setAdbPairStatus('Pairing...');
    const res = await api.adbPair(adbPairEndpoint, adbPairCode);
    setAdbPairStatus(res.ok ? `Paired! ${res.output}` : `Failed: ${res.error}`);
    if (res.ok) {
      setAdbPairCode('');
      notify('Phone paired successfully!');
      handleAdbDiscover();
    }
  };

  const handleAdbConnect = async (e) => {
    e.preventDefault();
    if (!adbEndpoint.trim()) return;
    setAdbStatus('Connecting...');
    const res = await api.adbConnect(adbEndpoint);
    setAdbStatus(res.ok ? `Connected: ${res.output}` : `Failed: ${res.error}`);
    if (res.ok) handleAdbDiscover();
  };

  const handleLaunchScrcpy = async () => {
    const res = await api.launchScrcpy({
      serial: adbEndpoint.trim() && /connected|active/i.test(adbStatus) ? adbEndpoint.trim() : undefined,
      turnScreenOff,
    });
    if (!res.ok) {
      notify(res.error);
    } else {
      notify(res.alreadyRunning ? 'Screen mirror is already open' : 'Launching Android screen mirror...');
    }
  };

  const handleStopScrcpy = async () => {
    await api.stopScrcpy();
    notify('Screen mirror stopped');
  };

  const handleStartNativeMirror = async () => {
    if (!connected) {
      notify('Connect your phone first');
      setTab('pair');
      return;
    }
    setTab('screen');
    const res = await api.sendCommand('start_screen_share', {});
    if (!res.ok) {
      notify(res.error);
    } else {
      notify('Check your phone and tap "Start now" to mirror (no Developer Options!)');
    }
  };

  const handleStopNativeMirror = async () => {
    const res = await api.sendCommand('stop_screen_share', {});
    if (res.ok) {
      setMirrorActive(false);
      notify('Screen mirror stopped');
    }
  };

  const sendScreenInput = async (payload) => {
    if (!connected || !mirrorTouchEnabled) return;
    await api.sendCommand('screen_input', payload);
  };

  const getNormalizedPoint = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleMirrorPointerDown = (e) => {
    e.preventDefault();
    if (!mirrorActive || !mirrorTouchEnabled) {
      if (mirrorActive && !mirrorTouchEnabled) {
        notify('Enable "Remote Touch Control" in DroidLink SETUP on your phone');
      }
      return;
    }
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    dragStartRef.current = { ...pt, t: Date.now() };
  };

  const handleMirrorPointerUp = (e) => {
    e.preventDefault();
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || !mirrorActive || !mirrorTouchEnabled) return;
    const end = getNormalizedPoint(e);
    if (!end) return;
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    if (dist < 0.025) {
      sendScreenInput({ action: 'tap', x: end.x, y: end.y });
    } else {
      const durationMs = Math.max(120, Math.min(900, Date.now() - start.t));
      sendScreenInput({
        action: 'swipe',
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        durationMs,
      });
    }
  };

  const qrHost = selectedHost || pairing?.host || '';
  const qrPayload = pairing
    ? JSON.stringify({
        host: qrHost,
        port: pairing.port,
        token: pairing.token,
        name: pairing.name,
      })
    : '';

  const qrBoxRef = useRef(null);

  const handleSaveQrPng = () => {
    const svg = qrBoxRef.current?.querySelector('svg');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const size = 640;
      const pad = 64;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.download = 'droidlink-pairing-qr.png';
      a.href = canvas.toDataURL('image/png');
      a.click();
    };
    img.src = url;
  };

  const unreadSmsCount = messages.filter((m) => m.type === 'inbox' && !m.read).length;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Smartphone size={17} />
          </div>
          <span>DroidLink</span>
        </div>

        <div className="device-card">
          <div className="device-row">
            <span className="device-name">{deviceStatus.deviceName}</span>
            <span className="status-pill">
              <span className={`status-dot ${isLive ? 'online' : ''}`} />
              {connected ? 'Live' : demoMode ? 'Demo' : 'Offline'}
            </span>
          </div>
          <div className="battery-bar-wrap">
            <BatteryCharging size={14} />
            <div className="battery-track">
              <div
                className={`battery-fill ${deviceStatus.batteryLevel < 20 ? 'low' : ''}`}
                style={{ width: `${Math.max(0, Math.min(100, deviceStatus.batteryLevel || 0))}%` }}
              />
            </div>
            <span>{isLive ? `${deviceStatus.batteryLevel}%` : '—'}</span>
          </div>
        </div>

        <nav className="nav-list">
          {TABS.map((t) => {
            const Icon = t.icon;
            const badge =
              t.id === 'notifications' && notifications.length
                ? notifications.length
                : t.id === 'messages' && unreadSmsCount
                  ? unreadSmsCount
                  : 0;
            return (
              <button
                key={t.id}
                className={`nav-btn ${tab === t.id ? 'active' : ''}`}
                onClick={() => {
                  setTab(t.id);
                  if (t.id === 'pair' && api) {
                    api.getStatus().then((s) => {
                      if (s.pairing) setPairing(s.pairing);
                    });
                  }
                }}
              >
                <span className="nav-btn-left">
                  <Icon size={16} />
                  <span>{t.label}</span>
                </span>
                {badge > 0 && <span className="badge">{badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {!connected && (
            <button className="btn btn-sm" onClick={enableDemo}>
              <Sparkles size={13} />
              {demoMode ? 'Reload Demo Data' : 'Try Demo Mode'}
            </button>
          )}
          <button className="btn btn-sm" onClick={handleSync} disabled={!connected}>
            <RefreshCw size={13} />
            Sync Now
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-title">{TABS.find((t) => t.id === tab)?.label}</div>
          <div className="topbar-actions">
            {demoMode && !connected && (
              <button
                className="btn btn-sm"
                onClick={() => {
                  setCallState({
                    state: 'ringing',
                    number: '+919876543210',
                    contactName: 'Mom',
                  });
                }}
              >
                <PhoneIncoming size={13} />
                Simulate Call
              </button>
            )}
            <button
              className="btn btn-primary btn-sm"
              onClick={() => (mirrorActive ? setTab('screen') : handleStartNativeMirror())}
            >
              <MonitorSmartphone size={13} />
              {mirrorActive ? 'Mirror Live' : 'Open Phone Screen'}
            </button>
          </div>
        </header>

        {callState.state !== 'idle' && (
          <div className="call-banner" style={{ flexWrap: 'wrap' }}>
            <div className="call-banner-info">
              <PhoneIncoming size={16} />
              <strong>{callState.state === 'ringing' ? 'Incoming Call' : 'Active Call'}:</strong>
              <span>{callState.contactName || callState.number || 'Unknown'}</span>
            </div>
            <div className="row-sm" style={{ flexWrap: 'wrap' }}>
              {callState.state === 'offhook' && (
                <>
                  <button
                    className={`btn btn-sm ${callAudioRoute === 'earpiece' ? 'btn-primary' : ''}`}
                    onClick={() => handleCallAudio('earpiece')}
                    title="Phone Earpiece"
                  >
                    <Phone size={12} /> Earpiece
                  </button>
                  <button
                    className={`btn btn-sm ${callAudioRoute === 'speaker' ? 'btn-primary' : ''}`}
                    onClick={() => handleCallAudio('speaker')}
                    title="Phone Speaker"
                  >
                    <Volume2 size={12} /> Speaker
                  </button>
                  <button
                    className={`btn btn-sm ${callAudioRoute === 'bluetooth' ? 'btn-primary' : ''}`}
                    onClick={() => handleCallAudio('bluetooth')}
                    title="Bluetooth Headset"
                  >
                    <Bluetooth size={12} /> Bluetooth
                  </button>
                  <button
                    className={`btn btn-sm ${callMuted ? 'btn-danger' : ''}`}
                    onClick={() => handleCallAudio(callMuted ? 'unmute' : 'mute')}
                    title={callMuted ? 'Unmute Mic' : 'Mute Mic'}
                  >
                    {callMuted ? <MicOff size={12} /> : <Mic size={12} />}
                    {callMuted ? 'Muted' : 'Mute'}
                  </button>
                </>
              )}
              {callState.state === 'ringing' && (
                <button className="btn btn-success btn-sm" onClick={() => handleCallAction('answer')}>
                  <PhoneCall size={13} /> Answer
                </button>
              )}
              <button
                className="btn btn-danger btn-sm"
                onClick={() => handleCallAction(callState.state === 'ringing' ? 'reject' : 'hangup')}
              >
                <PhoneOff size={13} /> {callState.state === 'ringing' ? 'Decline' : 'Hang Up'}
              </button>
            </div>
          </div>
        )}

        {tab === 'messages' && (
          <div className="content">
            <div className="messages-layout">
              <div className="thread-list">
                <form className="thread-header" onSubmit={handleStartNewThread}>
                  <input
                    className="input"
                    placeholder="New SMS number..."
                    value={newNumber}
                    onChange={(e) => setNewNumber(e.target.value)}
                  />
                  <button className="btn btn-sm" type="submit">
                    +
                  </button>
                </form>
                {threads.length === 0 ? (
                  <div className="empty-state">
                    <MessageSquare size={24} />
                    <p style={{ fontSize: 12 }}>No SMS yet. Pair your phone or try Demo Mode.</p>
                  </div>
                ) : (
                  threads.map((t) => (
                    <button
                      key={t.address}
                      className={`thread-item ${activeAddress === t.address ? 'active' : ''}`}
                      onClick={() => setSelectedAddress(t.address)}
                    >
                      <div className="thread-top">
                        <span className="thread-sender">{t.contactName}</span>
                        <span className="thread-time">{formatTime(t.latest.date)}</span>
                      </div>
                      <div className="thread-preview">{t.latest.body}</div>
                    </button>
                  ))
                )}
              </div>

              <div className="chat-pane">
                {activeThread ? (
                  <>
                    <div className="chat-head">
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{activeThread.contactName}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{activeThread.address}</div>
                      </div>
                      <button
                        className="btn btn-sm"
                        onClick={() => handlePlaceCall(activeThread.address, activeThread.contactName)}
                      >
                        <Phone size={13} /> Call via SIM
                      </button>
                    </div>
                    <div className="chat-messages">
                      {activeThread.items.map((m) => (
                        <div key={m.id} className={`bubble ${m.type === 'sent' ? 'sent' : ''}`}>
                          <span>{m.body}</span>
                          {m.otpCode && (
                            <button className="otp-chip" onClick={() => handleCopy(m.otpCode)}>
                              {copiedOtp === m.otpCode ? <Check size={12} /> : <Copy size={12} />}
                              OTP {m.otpCode}
                            </button>
                          )}
                          <span className="bubble-meta">{formatTime(m.date)}</span>
                        </div>
                      ))}
                    </div>
                    <form className="chat-composer" onSubmit={handleSendSms}>
                      <input
                        className="input"
                        placeholder="Reply via phone SIM..."
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                      />
                      <button className="btn btn-primary" type="submit" disabled={!draft.trim() || !isLive}>
                        <Send size={14} /> Send
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="empty-state">
                    <MessageSquare size={28} />
                    <h3>SMS & OTPs</h3>
                    <p style={{ fontSize: 13 }}>Select a conversation or pair your Android phone to view live texts.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'notifications' && (
          <div className="content scrollable">
            {notifications.length === 0 ? (
              <div className="empty-state">
                <Bell size={28} />
                <h3>No Notifications</h3>
                <p style={{ fontSize: 13 }}>Incoming WhatsApp, OTP, and app alerts will show up here live.</p>
              </div>
            ) : (
              <div className="notif-list">
                {notifications.map((n) => (
                  <div key={n.key} className="notif-card">
                    <div>
                      <div className="notif-app">
                        {n.appName || n.packageName} · {formatTime(n.time)}
                      </div>
                      <div className="notif-title">{n.title}</div>
                      <div className="notif-text">{n.text}</div>
                    </div>
                    <button className="btn btn-sm" onClick={() => handleDismissNotif(n.key)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'calls' && (
          <div className="content scrollable">
            <div className="calls-layout">
              <div className="card">
                <input
                  className="input dialer-display"
                  placeholder="Enter number"
                  value={dialNumber}
                  onChange={(e) => setDialNumber(e.target.value)}
                />
                <div className="dialpad">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => (
                    <button key={k} className="dial-key" onClick={() => setDialNumber((p) => p + k)}>
                      {k}
                    </button>
                  ))}
                </div>
                <div className="row-sm">
                  <button
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => handlePlaceCall()}
                    disabled={!dialNumber.trim() || !isLive}
                  >
                    <Phone size={14} /> Dial via SIM
                  </button>
                  <button
                    className="btn"
                    onClick={() => setDialNumber((p) => p.slice(0, -1))}
                    disabled={!dialNumber}
                  >
                    <Delete size={14} />
                  </button>
                </div>
                <div className="note-box">
                  Calls are dialed/answered through your phone&apos;s SIM remotely. Live call audio stays on your phone
                  (or multipoint Bluetooth earbuds) due to Android/macOS OS restrictions.
                </div>
              </div>

              <div className="card" style={{ overflowY: 'auto' }}>
                <h3 style={{ fontSize: 14, marginBottom: 8 }}>Call History</h3>
                {calls.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No calls synced yet.</p>
                ) : (
                  calls.map((c) => {
                    const Icon =
                      c.type === 'missed'
                        ? PhoneMissed
                        : c.type === 'outgoing'
                          ? PhoneOutgoing
                          : PhoneIncoming;
                    return (
                      <div key={c.id} className="call-row">
                        <div className="row-sm">
                          <Icon
                            size={15}
                            color={c.type === 'missed' ? '#ef4444' : c.type === 'outgoing' ? '#60a5fa' : '#22c55e'}
                          />
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>{c.contactName || c.number}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {c.number} · {formatTime(c.date)} · {formatDuration(c.duration)}
                            </div>
                          </div>
                        </div>
                        <button
                          className="btn btn-sm"
                          title={`Call ${c.contactName || c.number}`}
                          onClick={() => handlePlaceCall(c.number, c.contactName || '')}
                        >
                          <Phone size={12} /> Call
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'screen' && (
          <div className="content scrollable">
            <div className="mirror-layout">
              <div className="card mirror-viewer-card">
                <div className="device-row" style={{ width: '100%' }}>
                  <div className="row-sm">
                    <h3 style={{ fontSize: 15 }}>Native Phone Screen</h3>
                    <span className={mirrorActive ? 'pill-ok' : 'pill-muted'}>
                      {mirrorActive
                        ? `LIVE${mirrorMeta.fps ? ` · ${mirrorMeta.fps} FPS` : ''}`
                        : 'Idle'}
                    </span>
                  </div>
                  <span className={mirrorTouchEnabled ? 'pill-ok' : 'pill-warn'}>
                    {mirrorTouchEnabled ? 'Touch Control: ON' : 'View-Only'}
                  </span>
                </div>

                <div className="mirror-stage">
                  {mirrorFrame ? (
                    <img
                      src={mirrorFrame}
                      alt="Live Android screen"
                      className={`mirror-image ${mirrorTouchEnabled ? 'mirror-interactive' : ''}`}
                      draggable={false}
                      onPointerDown={handleMirrorPointerDown}
                      onPointerUp={handleMirrorPointerUp}
                      onPointerCancel={() => {
                        dragStartRef.current = null;
                      }}
                    />
                  ) : (
                    <div className="mirror-empty">
                      <MonitorSmartphone size={36} style={{ opacity: 0.45 }} />
                      <div style={{ fontWeight: 600, fontSize: 14 }}>No Developer Options Needed</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 240 }}>
                        Click <strong>Start Mirror</strong> below (or tap <strong>Share Screen to Mac</strong> on your phone).
                      </div>
                    </div>
                  )}
                </div>

                <div className="mirror-nav-bar">
                  <button
                    className="btn btn-sm"
                    disabled={!mirrorActive || !mirrorTouchEnabled}
                    onClick={() => sendScreenInput({ action: 'back' })}
                  >
                    Back
                  </button>
                  <button
                    className="btn btn-sm"
                    disabled={!mirrorActive || !mirrorTouchEnabled}
                    onClick={() => sendScreenInput({ action: 'home' })}
                  >
                    Home
                  </button>
                  <button
                    className="btn btn-sm"
                    disabled={!mirrorActive || !mirrorTouchEnabled}
                    onClick={() => sendScreenInput({ action: 'recents' })}
                  >
                    Recents
                  </button>
                </div>

                <div className="row-sm" style={{ width: '100%' }}>
                  {mirrorActive ? (
                    <button className="btn btn-danger" style={{ flex: 1 }} onClick={handleStopNativeMirror}>
                      Stop Mirror
                    </button>
                  ) : (
                    <button className="btn btn-primary" style={{ flex: 1 }} onClick={handleStartNativeMirror}>
                      <MonitorSmartphone size={14} /> Start Mirror (No Wireless Debugging)
                    </button>
                  )}
                </div>

                {!mirrorTouchEnabled && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.45 }}>
                    Want to click &amp; swipe from your Mac? Turn ON <strong>Remote Touch Control</strong> inside DroidLink&apos;s SETUP card on your phone.
                  </div>
                )}
              </div>

              <div className="stack-sm">
                <div className="card stack-sm">
                  <h3 style={{ fontSize: 15 }}>How Native Mirroring Works</h3>
                  <p style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    Uses Android&apos;s built-in <strong>MediaProjection</strong> over your encrypted DroidLink connection — works over Wi-Fi and Tailscale with <strong>Developer Options permanently OFF</strong> (safe for banking &amp; UPI apps).
                  </p>
                  <div className="kv-row">
                    <span>Developer Options</span>
                    <span className="pill-ok">Not required</span>
                  </div>
                  <div className="kv-row">
                    <span>Resolution</span>
                    <span className="mono">
                      {mirrorMeta.width && mirrorMeta.height ? `${mirrorMeta.width}×${mirrorMeta.height}` : 'Auto (max 720p)'}
                    </span>
                  </div>
                </div>

                <div className="card stack-sm">
                  <h3 style={{ fontSize: 14 }}>Optional: scrcpy (Developer Options / USB)</h3>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    Ultra-low-latency mirror with screen-off mode (<code>-S</code>). Requires Wireless Debugging or USB.
                  </p>
                  <div className="kv-row">
                    <span>adb / scrcpy</span>
                    <span className={tools.adb && tools.scrcpy ? 'pill-ok' : 'pill-warn'}>
                      {tools.adb && tools.scrcpy ? 'Ready' : 'Missing'}
                    </span>
                  </div>
                  <label className="row-sm" style={{ fontSize: 12.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={turnScreenOff}
                      onChange={(e) => setTurnScreenOff(e.target.checked)}
                    />
                    <span>Turn phone screen OFF while mirroring (<code>-S</code>)</span>
                  </label>
                  <div className="row-sm">
                    <button className="btn btn-sm" style={{ flex: 1 }} onClick={handleLaunchScrcpy}>
                      <MonitorSmartphone size={13} />
                      {scrcpyRunning ? 'scrcpy Running' : 'Launch scrcpy'}
                    </button>
                    {scrcpyRunning && (
                      <button className="btn btn-danger btn-sm" onClick={handleStopScrcpy}>
                        Stop
                      </button>
                    )}
                  </div>
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }} className="stack-sm">
                    <div className="device-row">
                      <span style={{ fontSize: 12, fontWeight: 600 }}>Wireless Debugging</span>
                      <button className="btn btn-sm" onClick={handleAdbDiscover}>
                        <RefreshCw size={12} /> Auto-Find
                      </button>
                    </div>
                    <form className="row-sm" onSubmit={handleAdbConnect}>
                      <input
                        className="input"
                        placeholder="Connect IP:PORT (e.g. 192.168.1.3:44855)"
                        value={adbEndpoint}
                        onChange={(e) => setAdbEndpoint(e.target.value)}
                      />
                      <button className="btn btn-sm" type="submit">Connect</button>
                    </form>
                    {adbStatus && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{adbStatus}</div>
                    )}
                    <form className="stack-sm" onSubmit={handleAdbPair}>
                      <div style={{ fontSize: 11.5, fontWeight: 600 }}>First-Time Pairing (6-digit code)</div>
                      <div className="row-sm">
                      <input
                        className="input"
                        placeholder="Pairing IP:PORT"
                        value={adbPairEndpoint}
                        onChange={(e) => setAdbPairEndpoint(e.target.value)}
                      />
                      <input
                        className="input"
                        style={{ maxWidth: 110 }}
                        placeholder="6-digit code"
                        value={adbPairCode}
                        onChange={(e) => setAdbPairCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      />
                      <button className="btn" type="submit">Pair</button>
                    </div>
                  </form>
                  {adbPairStatus && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{adbPairStatus}</div>
                  )}
                </div>

                {(adbDevices.length > 0 || adbDiscovered.length > 0) && (
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    {adbDevices
                      .filter((d) => d.state === 'device')
                      .slice(0, 2)
                      .map((d) => (
                        <div key={d.serial} className="mono">
                          ● {d.model} — {d.serial}
                        </div>
                      ))}
                  </div>
                )}

                <div className="note-box">
                  Works away from home too when both your Mac and Android phone are signed into{' '}
                  <strong>Tailscale</strong> (free private VPN).
                </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'pair' && (
          <div className="content scrollable">
            <div className="pair-grid">
              <div className="card stack-sm" style={{ alignItems: 'center' }}>
                <div className="qr-box" ref={qrBoxRef}>
                  {qrPayload ? (
                    <QRCodeSVG value={qrPayload} size={208} level="M" />
                  ) : (
                    <span style={{ color: '#111', fontSize: 12 }}>Loading QR...</span>
                  )}
                </div>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                  Scan with the <strong>DroidLink</strong> Android app, or save and send the QR image to upload it.
                </p>
                <div className="row-sm">
                  <button className="btn btn-sm btn-primary" onClick={handleSaveQrPng} disabled={!qrPayload}>
                    <Download size={12} /> Save QR PNG
                  </button>
                  <button className="btn btn-sm" onClick={handleRotateToken}>
                    <RefreshCw size={12} /> Regenerate QR
                  </button>
                </div>
              </div>

              <div className="card stack-sm">
                <h3 style={{ fontSize: 15 }}>Connection Details</h3>
                <div className="kv-row">
                  <span>Desktop Name</span>
                  <span className="mono">{pairing?.name || '—'}</span>
                </div>
                <div className="kv-row">
                  <span>Network / QR IP</span>
                  <div className="row-sm" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {(pairing?.addresses || []).map((a) => (
                      <button
                        key={a.address}
                        className={`btn btn-sm ${qrHost === a.address ? 'btn-primary' : ''}`}
                        onClick={() => setSelectedHost(a.address)}
                      >
                        {a.label || a.name}: {a.address}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="kv-row">
                  <span>WebSocket URL</span>
                  <span className="mono">
                    {pairing ? `ws://${qrHost}:${pairing.port}` : '—'}
                  </span>
                </div>
                <div className="kv-row">
                  <span>Pairing Token</span>
                  <span className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {pairing ? `${pairing.token.slice(0, 12)}…` : '—'}
                    {pairing && (
                      <button className="btn btn-sm" onClick={() => handleCopy(pairing.token)}>
                        <Copy size={11} />
                      </button>
                    )}
                  </span>
                </div>
                <div className="kv-row">
                  <span>Phone Status</span>
                  <span className={connected ? 'pill-ok' : 'pill-warn'}>
                    {connected ? `Connected (${clientInfo?.deviceName})` : 'Waiting for phone'}
                  </span>
                </div>
                <div className="note-box">
                  <strong>Oppo F19 Pro (ColorOS) Setup:</strong> After installing the companion APK, set Battery →{' '}
                  <strong>Allow background activity</strong> and lock the app in Recents so ColorOS never kills the
                  live connection.
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {simPicker && (
        <div className="modal-backdrop" onClick={() => setSimPicker(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 style={{ fontSize: 15 }}>Choose SIM to call</h3>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                {simPicker.contactName || simPicker.number}
                {simPicker.contactName ? ` · ${simPicker.number}` : ''}
              </p>
            </div>
            <div className="stack-sm">
              {sims.map((sim) => (
                <button
                  key={`${sim.slotIndex}-${sim.subscriptionId}`}
                  className="sim-option"
                  onClick={() => executePlaceCall(simPicker.number, simPicker.contactName, sim)}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{sim.carrierName || sim.displayName}</div>
                    {sim.number && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{sim.number}</div>
                    )}
                  </div>
                  <span className="sim-badge">SIM {sim.slotIndex + 1}</span>
                </button>
              ))}
            </div>
            <button className="btn btn-sm" onClick={() => setSimPicker(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
