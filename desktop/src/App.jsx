import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BatteryCharging,
  Bluetooth,
  Image as ImageIcon,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  MonitorSmartphone,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  QrCode,
  RefreshCw,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import DeviceMapCard from './DeviceMapCard.jsx';
import PhotoLightbox from './PhotoLightbox.jsx';
import VideoLightbox from './VideoLightbox.jsx';
import DashboardTab from './components/DashboardTab.jsx';
import MessagesTab from './components/MessagesTab.jsx';
import PhotosFilesTab from './components/PhotosFilesTab.jsx';
import NotificationsTab from './components/NotificationsTab.jsx';
import ContactsTab, { ContactDetailsModal } from './components/ContactsTab.jsx';
import CallsTab from './components/CallsTab.jsx';
import ScreenControlTab from './components/ScreenControlTab.jsx';
import PairTab from './components/PairTab.jsx';
import SplashOverlay from './components/SplashOverlay.jsx';
import { DEMO_CALLS, DEMO_MESSAGES, DEMO_NOTIFS, DEMO_SIMS } from './data/demoData.js';
import { isVideoEntry } from './utils/formatters.js';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'photos', label: 'Photos & Files', icon: ImageIcon },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'calls', label: 'Calls & Dialer', icon: Phone },
  { id: 'map', label: 'Location Map', icon: MapPin },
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
  const [devices, setDevices] = useState([]);
  const [activeDeviceId, setActiveDeviceId] = useState('');
  const [relayUrlDraft, setRelayUrlDraft] = useState('');
  const [relayStatus, setRelayStatus] = useState({ connected: false, status: 'Off' });
  const [keepAwake, setKeepAwake] = useState(false);
  const [allowRemoteFiles, setAllowRemoteFiles] = useState(true);
  const [launchAtLogin, setLaunchAtLogin] = useState(true);
  const [isPackaged, setIsPackaged] = useState(false);
  const [desktopNameDraft, setDesktopNameDraft] = useState('');
  const [phoneNameDraft, setPhoneNameDraft] = useState('');
  const [pairing, setPairing] = useState(null);
  const [selectedHost, setSelectedHost] = useState('');
  const [deviceStatus, setDeviceStatus] = useState({
    deviceName: 'No phone paired',
    batteryLevel: 0,
    isCharging: false,
    networkType: 'Offline',
  });

  const [messages, setMessages] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [contactSearch, setContactSearch] = useState('');
  const [selectedContact, setSelectedContact] = useState(null);
  const [selectedAddress, setSelectedAddress] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [draft, setDraft] = useState('');

  const [notifications, setNotifications] = useState([]);
  const [expandedNotifs, setExpandedNotifs] = useState({});
  const [replyDrafts, setReplyDrafts] = useState({});
  const [mediaState, setMediaState] = useState({
    active: false,
    title: '',
    artist: '',
    album: '',
    appName: '',
    isPlaying: false,
    durationMs: 0,
    positionMs: 0,
    updatedAt: 0,
    coverArt: '',
  });
  const [calls, setCalls] = useState([]);
  const [sims, setSims] = useState([]);
  const [simPicker, setSimPicker] = useState(null);
  const [callState, setCallState] = useState({ state: 'idle', number: '', contactName: '' });
  const [callAudioRoute, setCallAudioRoute] = useState('earpiece');
  const [callMuted, setCallMuted] = useState(false);
  const [dialNumber, setDialNumber] = useState('');

  const [mirrorActive, setMirrorActive] = useState(false);
  const [mirrorTouchEnabled, setMirrorTouchEnabled] = useState(false);
  const [mirrorAudioAvailable, setMirrorAudioAvailable] = useState(false);
  const [mirrorAudioEnabled, setMirrorAudioEnabled] = useState(true);
  const [mirrorMeta, setMirrorMeta] = useState({ width: 0, height: 0, fps: 0 });
  const [screenMode, setScreenMode] = useState('native');

  const [phoneRinging, setPhoneRinging] = useState(false);
  const [clipText, setClipText] = useState('');
  const [pairRequest, setPairRequest] = useState(null);

  const [phoneLocation, setPhoneLocation] = useState(() => {
    try {
      const raw = localStorage.getItem('droidlink_phone_loc');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [macLocation, setMacLocation] = useState(() => {
    try {
      const raw = localStorage.getItem('droidlink_mac_loc');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [phoneLocError, setPhoneLocError] = useState('');
  const [locLoadingPhone, setLocLoadingPhone] = useState(false);
  const [locLoadingMac, setLocLoadingMac] = useState(false);

  const [photos, setPhotos] = useState([]);
  const [photosTotal, setPhotosTotal] = useState(0);
  const [photosHasMore, setPhotosHasMore] = useState(false);
  const [photosPermOk, setPhotosPermOk] = useState(true);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [activePhoto, setActivePhoto] = useState(null);
  const [activeVideo, setActiveVideo] = useState(null);
  const activeVideoRef = useRef(null);
  useEffect(() => {
    activeVideoRef.current = activeVideo;
  }, [activeVideo]);

  const [selectedPhotoIds, setSelectedPhotoIds] = useState([]);
  const [videos, setVideos] = useState([]);
  const [videosTotal, setVideosTotal] = useState(0);
  const [videosHasMore, setVideosHasMore] = useState(false);
  const [videosPermOk, setVideosPermOk] = useState(true);
  const [videosLoading, setVideosLoading] = useState(false);
  const [selectedVideoIds, setSelectedVideoIds] = useState([]);
  const [mediaSubTab, setMediaSubTab] = useState('photos');
  const [filesCategory, setFilesCategory] = useState('storage');
  const [filesPath, setFilesPath] = useState('');
  const [filesParentPath, setFilesParentPath] = useState('');
  const [filesEntries, setFilesEntries] = useState([]);
  const [filesAllGranted, setFilesAllGranted] = useState(true);
  const [filesPermNeeded, setFilesPermNeeded] = useState(false);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState('');
  const [selectedFileKeys, setSelectedFileKeys] = useState([]);
  const [transfers, setTransfers] = useState([]);

  const photosScrollRef = useRef(null);
  const photosSentinelRef = useRef(null);
  const videosSentinelRef = useRef(null);

  const [tools, setTools] = useState({ adb: false, scrcpy: false });
  const [adbEndpoint, setAdbEndpoint] = useState('');
  const [adbPairEndpoint, setAdbPairEndpoint] = useState('');
  const [adbPairCode, setAdbPairCode] = useState('');
  const [adbStatus, setAdbStatus] = useState('');
  const [adbPairStatus, setAdbPairStatus] = useState('');
  const [adbDevices, setAdbDevices] = useState([]);
  const [turnScreenOff, setTurnScreenOff] = useState(true);
  const [scrcpyRunning, setScrcpyRunning] = useState(false);

  const [toast, setToast] = useState('');
  const [copiedOtp, setCopiedOtp] = useState('');

  const notify = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  }, []);

  const upsertTransfer = useCallback((update) => {
    if (!update?.transferId) return;
    setTransfers((prev) => {
      const idx = prev.findIndex((t) => t.transferId === update.transferId);
      const merged = {
        ...(idx >= 0 ? prev[idx] : {}),
        ...update,
        updatedAt: Date.now(),
      };
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = merged;
        return next;
      }
      return [merged, ...prev].slice(0, 25);
    });
  }, []);

  const handleMirrorMeta = useCallback((next) => {
    if (!next) return;
    setMirrorMeta((prev) =>
      prev.width === next.width && prev.height === next.height && prev.fps === next.fps
        ? prev
        : next
    );
  }, []);

  const handleMirrorActiveChange = useCallback((next) => {
    setMirrorActive((prev) => (prev === next ? prev : next));
  }, []);

  useEffect(() => {
    if (!api) return;

    api.getStatus().then((s) => {
      setConnected(s.connected);
      setClientInfo(s.clientInfo);
      setDevices(Array.isArray(s.devices) ? s.devices : []);
      setActiveDeviceId(s.activeDeviceId || '');
      setPairing(s.pairing);
      setDesktopNameDraft(s.pairing?.name || '');
      setPhoneNameDraft(s.clientInfo?.deviceName || '');
      setRelayUrlDraft(s.pairing?.relayUrl || '');
      if (s.relayStatus) setRelayStatus(s.relayStatus);
      setKeepAwake(Boolean(s.keepAwake));
      setAllowRemoteFiles(s.allowRemoteFiles !== false);
      setLaunchAtLogin(s.launchAtLogin !== false);
      setIsPackaged(Boolean(s.isPackaged));
      setScrcpyRunning(Boolean(s.scrcpyRunning));
      if (s.connected) {
        if (s.clientInfo?.deviceName) {
          setDeviceStatus((prev) => ({ ...prev, deviceName: s.clientInfo.deviceName }));
        }
        api.sendCommand('request_sync', {});
        if (!didInitialRoute) {
          didInitialRoute = true;
          setTab('dashboard');
        }
      }
    });

    api.checkTools?.().then((t) => {
      if (t) setTools(t);
    });

    const offStatus = api.onStatus((s) => {
      setConnected(s.connected);
      setClientInfo(s.clientInfo);
      setDevices(Array.isArray(s.devices) ? s.devices : []);
      setActiveDeviceId(s.activeDeviceId || '');
      setPairing(s.pairing);
      if (s.clientInfo?.deviceName) setPhoneNameDraft(s.clientInfo.deviceName);
      if (s.pairing?.name) setDesktopNameDraft((prev) => prev || s.pairing.name);
      if (s.connected) {
        if (demoModeRef.current) {
          setDemoMode(false);
          setMessages([]);
          setContacts([]);
          setCalls([]);
          setSims([]);
          setSelectedAddress('');
          setMediaState({ active: false, title: '', artist: '', appName: '', isPlaying: false });
        }
        setNotifications([]);
        setExpandedNotifs({});
        setReplyDrafts({});
        setDeviceStatus((prev) => ({
          ...prev,
          deviceName: s.clientInfo?.deviceName || 'Android Phone',
        }));
        notify(`Connected to ${s.clientInfo?.deviceName || 'Android Phone'}`);
      } else if (!demoModeRef.current) {
        notify('Phone disconnected');
      }
    });

    const offTraySettings = api.onSettingsChanged
      ? api.onSettingsChanged((st) => {
        if (typeof st.keepAwake === 'boolean') setKeepAwake(st.keepAwake);
        if (typeof st.launchAtLogin === 'boolean') setLaunchAtLogin(st.launchAtLogin);
        if (typeof st.allowRemoteFiles === 'boolean') setAllowRemoteFiles(st.allowRemoteFiles);
      })
      : () => { };

    const offScrcpy = api.onScrcpy
      ? api.onScrcpy((s) => {
        setScrcpyRunning(Boolean(s.running));
        if (s.error) notify(`scrcpy error: ${s.error}`);
      })
      : () => { };

    const offFileProgress = api.onFileProgress
      ? api.onFileProgress((p) => {
        if (p.kind === 'preview') {
          setActiveVideo((prev) =>
            prev && prev.streamId === p.transferId
              ? {
                ...prev,
                transferred: p.transferred ?? prev.transferred,
                total: p.total ?? prev.total,
                ready: Boolean(p.done && !p.error),
                url: p.previewUrl || prev.url,
                error: p.error || '',
              }
              : prev
          );
          return;
        }
        upsertTransfer(p);
        if (p.done && p.error) {
          notify(`Transfer failed (${p.name}): ${p.error}`);
        } else if (p.done && p.direction === 'to_mac') {
          notify(`Received ${p.name} in Downloads/DroidLink`);
        }
      })
      : () => { };

    const offRelay = api.onRelayStatus
      ? api.onRelayStatus((st) => setRelayStatus(st))
      : () => { };

    const offEvent = api.onEvent((evt) => {
      const { type, payload, isActiveDevice } = evt;
      if (
        isActiveDevice === false &&
        type !== 'pair_request' &&
        type !== 'server_error' &&
        type !== 'file_progress'
      ) {
        return;
      }
      switch (type) {
        case 'device_status':
          setDeviceStatus((prev) => ({ ...prev, ...payload }));
          if (Array.isArray(payload.sims)) setSims(payload.sims);
          break;
        case 'sim_list':
          if (Array.isArray(payload.sims)) setSims(payload.sims);
          break;
        case 'sms_list':
          if (Array.isArray(payload.messages)) setMessages(payload.messages);
          break;
        case 'contacts_list':
          if (Array.isArray(payload.contacts)) setContacts(payload.contacts);
          break;
        case 'sms_received':
          setMessages((prev) => [
            { ...payload, type: 'inbox', read: false },
            ...prev.filter((m) => m.id !== payload.id),
          ]);
          break;
        case 'sms_sent_ack':
          if (payload.success) {
            const slotLabel = typeof payload.simSlot === 'number' && payload.simSlot >= 0 ? ` via SIM ${payload.simSlot + 1}` : ' via SIM';
            notify(`SMS sent${slotLabel}`);
          } else {
            notify(`SMS failed: ${payload.error || 'error'}`);
          }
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
          if (Array.isArray(payload.calls)) setCalls(payload.calls);
          break;
        case 'screen_status':
          setMirrorActive(Boolean(payload.active));
          if (typeof payload.touchEnabled === 'boolean') setMirrorTouchEnabled(payload.touchEnabled);
          if (typeof payload.audioAvailable === 'boolean') setMirrorAudioAvailable(payload.audioAvailable);
          if (typeof payload.audioEnabled === 'boolean') setMirrorAudioEnabled(payload.audioEnabled);
          if (!payload.active) {
            setMirrorMeta((prev) => ({ ...prev, fps: 0 }));
            if (payload.reason === 'canceled' || payload.reason === 'permission_denied') {
              notify('Screen share canceled on phone');
            } else if (payload.reason && /encoder_failed|projection_failed/i.test(payload.reason)) {
              notify(`Mirror error: ${payload.reason}`);
            }
          }
          break;
        case 'action_ack':
          if (payload.action === 'reply_notification') {
            notify(payload.success ? 'Reply sent!' : `Reply failed: ${payload.error || 'error'}`);
          } else if (payload.action === 'clipboard_set') {
            notify(payload.success ? 'Copied to phone clipboard!' : `Clipboard failed: ${payload.error || 'error'}`);
          } else if (payload.action === 'file_send') {
            notify(payload.success ? payload.message || 'File sent to phone!' : `File failed: ${payload.error || 'error'}`);
          } else if (payload.action === 'photo_stream') {
            notify(payload.success ? payload.message || 'Photo saved to Downloads/DroidLink!' : `Photo failed: ${payload.error || 'error'}`);
          } else if (payload.action === 'file_pull') {
            notify(payload.success ? payload.message || 'File saved to Downloads/DroidLink!' : `File failed: ${payload.error || 'error'}`);
          } else if (payload.action === 'disable_touch_control') {
            setMirrorTouchEnabled(false);
            notify(payload.message || 'Touch Control turned OFF — safe for banking apps!');
          } else if (!payload.success) {
            notify(`Action failed: ${payload.error || payload.action}`);
          }
          break;
        case 'files_list':
          setFilesLoading(false);
          setFilesAllGranted(payload.allFilesGranted !== false);
          setFilesPermNeeded(Boolean(payload.permissionNeeded));
          setFilesPath(payload.path || '');
          setFilesParentPath(payload.parentPath || '');
          setFilesEntries(Array.isArray(payload.entries) ? payload.entries : []);
          setFilesError(payload.error || '');
          setSelectedFileKeys([]);
          break;
        case 'file_progress':
          if (payload.kind === 'preview') {
            setActiveVideo((prev) =>
              prev && prev.streamId === payload.transferId
                ? {
                  ...prev,
                  transferred: payload.transferred ?? prev.transferred,
                  total: payload.total ?? prev.total,
                  ready: prev.ready || Boolean(payload.done && !payload.error),
                  error: payload.error || prev.error || '',
                }
                : prev
            );
          } else {
            upsertTransfer(payload);
          }
          break;
        case 'photos_list':
          setPhotosLoading(false);
          setPhotosPermOk(payload.permissionGranted !== false);
          setPhotosTotal(payload.total || 0);
          setPhotosHasMore(Boolean(payload.hasMore));
          if (Array.isArray(payload.items)) {
            if ((payload.offset || 0) === 0) {
              setPhotos(payload.items);
            } else {
              setPhotos((prev) => {
                const seen = new Set(prev.map((p) => p.id));
                return [...prev, ...payload.items.filter((p) => !seen.has(p.id))];
              });
            }
          }
          break;
        case 'videos_list':
          setVideosLoading(false);
          setVideosPermOk(payload.permissionGranted !== false);
          setVideosTotal(payload.total || 0);
          setVideosHasMore(Boolean(payload.hasMore));
          if (Array.isArray(payload.items)) {
            if ((payload.offset || 0) === 0) {
              setVideos(payload.items);
            } else {
              setVideos((prev) => {
                const seen = new Set(prev.map((v) => v.id));
                return [...prev, ...payload.items.filter((v) => !seen.has(v.id))];
              });
            }
          }
          break;
        case 'photo_full':
          setActivePhoto((prev) =>
            prev && prev.id === payload.id
              ? { ...prev, data: payload.data, mimeType: payload.mimeType || prev.mimeType, name: payload.name || prev.name, loading: false }
              : prev
          );
          break;
        case 'find_phone_state':
          setPhoneRinging(Boolean(payload.ringing));
          break;
        case 'phone_location':
          setLocLoadingPhone(false);
          if (payload.permissionGranted === false || (payload.error && payload.lat == null)) {
            setPhoneLocError(payload.error || 'Location unavailable on phone');
          } else if (typeof payload.lat === 'number' && typeof payload.lng === 'number') {
            setPhoneLocError('');
            setPhoneLocation(payload);
            try {
              localStorage.setItem('droidlink_phone_loc', JSON.stringify(payload));
            } catch {
              // ignore storage quota
            }
          }
          break;
        case 'clipboard_data':
          if (typeof payload.text === 'string' && payload.text) {
            api.copyText(payload.text);
            notify('Pulled phone clipboard to Mac!');
          } else {
            notify('Phone clipboard is empty (or blocked while locked)');
          }
          break;
        case 'media_state':
          setMediaState((prev) => ({
            active: Boolean(payload.active),
            title: payload.title || '',
            artist: payload.artist || '',
            album: payload.album || '',
            appName: payload.appName || '',
            isPlaying: Boolean(payload.isPlaying),
            durationMs: payload.durationMs || 0,
            positionMs: payload.positionMs || 0,
            updatedAt: payload.updatedAt || Date.now(),
            coverArt:
              typeof payload.coverArt === 'string'
                ? payload.coverArt
                : prev.title === (payload.title || '')
                  ? prev.coverArt
                  : '',
          }));
          break;
        case 'server_error':
          notify(`Server error: ${payload.message}`);
          break;
        case 'pair_request':
          setPairRequest(payload);
          break;
        case 'pair_code_used':
          notify(`${payload.deviceName || 'Phone'} verified Pair Code — connecting (${payload.transport === 'relay' ? 'Remote' : 'Wi-Fi'})...`);
          break;
        default:
          break;
      }
    });

    return () => {
      offStatus();
      offTraySettings();
      offScrcpy();
      offFileProgress();
      offRelay();
      offEvent();
    };
  }, [api, upsertTransfer, notify]);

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
    setMediaState({
      active: true,
      title: 'Starboy',
      artist: 'The Weeknd, Daft Punk',
      album: 'Starboy (Deluxe)',
      appName: 'Spotify',
      isPlaying: true,
      durationMs: 230000,
      positionMs: 105000,
      updatedAt: Date.now(),
      coverArt: '',
    });
    setSelectedAddress('VK-HDFCBK');
    setTab('dashboard');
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

  const executeSendSms = async (target, text, contactName = '', sim = null) => {
    setSimPicker(null);
    const tempMsg = {
      id: `local-${Date.now()}`,
      address: target,
      contactName: contactName || activeThread?.contactName || target,
      body: text,
      date: Date.now(),
      type: 'sent',
      read: true,
    };
    setMessages((prev) => [...prev, tempMsg]);
    setDraft('');

    if (demoMode && !connected) {
      const simLabel = sim ? ` (SIM ${sim.slotIndex + 1} · ${sim.carrierName})` : '';
      notify(`Demo mode: SMS queued${simLabel}`);
      return;
    }

    const payload = { requestId: tempMsg.id, address: target, body: text };
    if (sim) {
      payload.simSlot = sim.slotIndex;
      payload.subscriptionId = sim.subscriptionId;
    }
    const res = await api.sendCommand('send_sms', payload);
    if (!res.ok) notify(res.error);
  };

  const handleSendSms = async (e) => {
    e.preventDefault();
    const target = activeAddress.trim();
    const text = draft.trim();
    if (!target || !text) return;

    if (sims.length > 1) {
      setSimPicker({
        mode: 'sms',
        number: target,
        contactName: activeThread?.contactName || target,
        body: text,
      });
      return;
    }

    await executeSendSms(target, text, activeThread?.contactName || target, sims[0] || null);
  };

  const openContactThread = (name, number) => {
    const addr = number.trim();
    if (!addr) return;
    setSelectedAddress(addr);
    setNewNumber('');
    if (!messages.some((m) => m.address === addr)) {
      setMessages((prev) => [
        {
          id: `init-${Date.now()}`,
          address: addr,
          contactName: name || addr,
          body: 'New conversation — type below to send via SIM',
          date: Date.now(),
          type: 'sent',
          read: true,
        },
        ...prev,
      ]);
    }
  };

  const matchingContacts = useMemo(() => {
    const q = newNumber.trim().toLowerCase();
    if (!q) return [];
    return contacts
      .filter((c) => (c.name || '').toLowerCase().includes(q) || (c.number || '').toLowerCase().includes(q))
      .slice(0, 6);
  }, [contacts, newNumber]);

  const contactByDigits = useMemo(() => {
    const map = new Map();
    for (const c of contacts) {
      const digits = (c.number || '').replace(/\D/g, '');
      if (digits.length >= 7) {
        const key = digits.length > 10 ? digits.slice(-10) : digits;
        if (!map.has(key)) map.set(key, c.name || c.number);
      }
    }
    return map;
  }, [contacts]);

  const lookupContactLabel = useCallback((rawNumber, fallback = '') => {
    if (fallback && fallback !== rawNumber) return fallback;
    const digits = (rawNumber || '').replace(/\D/g, '');
    if (digits.length >= 7) {
      const key = digits.length > 10 ? digits.slice(-10) : digits;
      if (contactByDigits.has(key)) return contactByDigits.get(key);
    }
    return fallback || rawNumber || 'Unknown';
  }, [contactByDigits]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.number || '').toLowerCase().includes(q)
    );
  }, [contacts, contactSearch]);

  const callSearchMatches = useMemo(() => {
    const q = dialNumber.trim().toLowerCase();
    if (!q) return [];
    return contacts
      .filter((c) => (c.name || '').toLowerCase().includes(q) || (c.number || '').toLowerCase().includes(q))
      .slice(0, 5);
  }, [contacts, dialNumber]);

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

  const toggleExpandNotif = (key) => {
    setExpandedNotifs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleMediaControl = async (action, positionMs = null) => {
    if (demoMode && !connected) {
      if (action === 'play_pause') {
        setMediaState((prev) => ({ ...prev, isPlaying: !prev.isPlaying, updatedAt: Date.now() }));
      } else if (action === 'seek' && positionMs !== null) {
        setMediaState((prev) => ({ ...prev, positionMs, updatedAt: Date.now() }));
      } else {
        notify(`Demo media: ${action}`);
      }
      return;
    }
    const payload = positionMs !== null ? { action, positionMs } : { action };
    const res = await api?.sendCommand('media_control', payload);
    if (res && !res.ok) notify(res.error);
  };

  const handleReplyNotif = async (e, notif) => {
    e.preventDefault();
    const text = (replyDrafts[notif.key] || '').trim();
    if (!text) return;
    if (demoMode && !connected) {
      notify(`Demo reply sent to ${notif.appName}`);
      setReplyDrafts((prev) => ({ ...prev, [notif.key]: '' }));
      return;
    }
    const res = await api.sendCommand('reply_notification', { key: notif.key, text });
    if (res.ok) {
      setReplyDrafts((prev) => ({ ...prev, [notif.key]: '' }));
    } else {
      notify(res.error);
    }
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

  const handleRotatePairCode = async () => {
    if (!api?.rotatePairCode) return;
    const next = await api.rotatePairCode();
    if (next) setPairing(next);
    notify('Generated new 6-digit Pair Code');
  };

  const handleRespondPair = async (allow) => {
    if (!pairRequest || !api?.respondPair) return;
    const req = pairRequest;
    setPairRequest(null);
    const res = await api.respondPair(req.requestId, allow);
    if (!res?.ok) {
      notify(res?.error || 'Pair request expired');
    } else if (allow) {
      notify(`Paired & connected to ${req.deviceName}!`);
    } else {
      notify(`Declined ${req.deviceName}`);
    }
  };

  const handleLoadPhotos = async (offset = 0) => {
    if (!connected) {
      notify('Connect your phone first');
      return;
    }
    setPhotosLoading(true);
    const res = await api?.sendCommand('photos_list_req', { limit: 24, offset });
    if (res && !res.ok) {
      setPhotosLoading(false);
      notify(res.error);
    }
  };

  const handleLoadVideos = async (offset = 0) => {
    if (!connected) {
      notify('Connect your phone first');
      return;
    }
    setVideosLoading(true);
    const res = await api?.sendCommand('videos_list_req', { limit: 24, offset });
    if (res && !res.ok) {
      setVideosLoading(false);
      notify(res.error);
    }
  };

  const toggleVideoSelected = (id, e) => {
    e?.stopPropagation();
    setSelectedVideoIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDownloadSelectedVideos = async () => {
    if (!connected || selectedVideoIds.length === 0) return;
    const ids = [...selectedVideoIds];
    setSelectedVideoIds([]);
    notify(`Streaming ${ids.length} video(s) to Downloads/DroidLink...`);
    for (const id of ids) {
      await api?.sendCommand('file_pull_req', { source: 'videos', path: '', id, port: 8767 });
    }
  };

  const handleOpenPhoto = async (photo) => {
    setActivePhoto({ ...photo, loading: true, data: null });
    await api?.sendCommand('photo_full_req', { id: photo.id });
  };

  const activePhotoIndex = activePhoto ? photos.findIndex((p) => p.id === activePhoto.id) : -1;

  const handleStepPhoto = (delta) => {
    if (activePhotoIndex < 0) return;
    const nextIdx = activePhotoIndex + delta;
    if (nextIdx >= 0 && nextIdx < photos.length) {
      handleOpenPhoto(photos[nextIdx]);
      if (delta > 0 && nextIdx >= photos.length - 4 && photosHasMore && !photosLoading) {
        handleLoadPhotos(photos.length);
      }
    }
  };

  const videoEntries = useMemo(
    () => (mediaSubTab === 'videos' ? videos : filesEntries.filter((en) => isVideoEntry(en))),
    [mediaSubTab, videos, filesEntries]
  );

  const handleCloseVideo = async () => {
    const cur = activeVideoRef.current;
    setActiveVideo(null);
    if (cur?.streamId) {
      await api?.releaseVideoPreview?.(cur.streamId);
    }
  };

  const handleOpenVideo = async (entry) => {
    if (!connected || !entry || entry.isDir) return;
    if (!api?.startVideoPreview) {
      notify('Please restart DroidLink to enable video playback.');
      return;
    }
    const prev = activeVideoRef.current;
    if (prev?.streamId) {
      api?.releaseVideoPreview?.(prev.streamId);
    }
    const res = await api.startVideoPreview(entry.name, entry.mimeType || 'video/mp4');
    if (!res?.ok) {
      notify(res?.error || 'Could not start video preview');
      return;
    }
    setActiveVideo({
      streamId: res.streamId,
      url: res.url,
      entry,
      name: entry.name,
      size: entry.size || 0,
      transferred: 0,
      total: entry.size || 0,
      ready: false,
      error: '',
      savedPath: '',
    });
    await api.sendCommand('video_preview_req', {
      streamId: res.streamId,
      source: entry.source || filesCategory,
      path: entry.path || '',
      id: entry.id || '',
      port: res.port || 8767,
    });
  };

  const handleSaveActiveVideo = async () => {
    if (!activeVideo?.streamId || !api?.saveVideoPreview) return;
    const res = await api.saveVideoPreview(activeVideo.streamId);
    if (res?.ok) {
      setActiveVideo((prev) => (prev ? { ...prev, saved: true, savedPath: res.savedPath } : prev));
      notify(`Saved to Downloads/DroidLink/${res.fileName}`);
    } else {
      notify(res?.error || 'Could not save video');
    }
  };

  const activeVideoIndex = activeVideo
    ? videoEntries.findIndex((v) => (v.id || v.path || v.name) === (activeVideo.entry?.id || activeVideo.entry?.path || activeVideo.name))
    : -1;

  const handleStepVideo = (delta) => {
    if (activeVideoIndex < 0) return;
    const nextIdx = activeVideoIndex + delta;
    if (nextIdx >= 0 && nextIdx < videoEntries.length) {
      handleOpenVideo(videoEntries[nextIdx]);
    }
  };

  const handleSaveActivePhoto = async () => {
    if (!activePhoto?.data || !api?.saveFile) return;
    const res = await api.saveFile(activePhoto.name, activePhoto.data);
    if (res?.ok) {
      notify(`Saved to Downloads/DroidLink/${res.fileName}`);
      api?.revealFile?.(res.path);
    } else {
      notify(res?.error || 'Could not save photo');
    }
  };

  const handleRevealFile = async (filePath) => {
    if (api?.revealFile) {
      await api.revealFile(filePath);
    } else {
      await api?.openDownloads?.();
    }
  };

  const handleSendFileToPhone = async () => {
    if (!api?.sendFileDialog) return;
    const res = await api.sendFileDialog();
    if (res?.canceled) return;
    if (res?.ok) {
      const count = res.files?.length || 1;
      notify(count === 1 ? `Sending ${res.files[0].name}...` : `Sending ${count} files to phone...`);
      if (res.errors?.length) notify(`Skipped: ${res.errors[0]}`);
    } else {
      notify(res?.error || 'File send failed');
    }
  };

  const handleOpenDownloads = async () => {
    if (!api?.openDownloads) {
      notify('Please restart DroidLink to enable Open Folder.');
      return;
    }
    const res = await api.openDownloads();
    if (!res?.ok) {
      notify(res?.error || 'Could not open Downloads/DroidLink folder');
    }
  };

  const handleLoadFiles = async (category = filesCategory, relPath = filesPath) => {
    if (!connected) {
      notify('Connect your phone first');
      return;
    }
    setFilesCategory(category);
    setFilesLoading(true);
    setFilesError('');
    const res = await api?.sendCommand('files_list_req', { category, path: relPath });
    if (res && !res.ok) {
      setFilesLoading(false);
      notify(res.error);
    }
  };

  const handleOpenFolderEntry = (entry) => {
    if (!entry?.isDir) return;
    handleLoadFiles('storage', entry.path);
  };

  const handlePullSingleFile = async (entry) => {
    if (!connected || !entry || entry.isDir) return;
    const res = await api?.sendCommand('file_pull_req', {
      source: entry.source || filesCategory,
      path: entry.path || '',
      id: entry.id || '',
      port: 8767,
    });
    notify(res?.ok ? `Downloading ${entry.name}...` : (res?.error || 'Could not download file'));
  };

  const togglePhotoSelected = (id, e) => {
    e?.stopPropagation();
    setSelectedPhotoIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDownloadSelectedPhotos = async () => {
    if (!connected || selectedPhotoIds.length === 0) return;
    const ids = [...selectedPhotoIds];
    setSelectedPhotoIds([]);
    notify(`Streaming ${ids.length} photo(s) to Downloads/DroidLink...`);
    for (const id of ids) {
      await api?.sendCommand('photo_stream_req', { id, port: 8767 });
    }
  };

  const toggleFileSelected = (key, e) => {
    e?.stopPropagation();
    setSelectedFileKeys((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleDownloadSelectedFiles = async () => {
    if (!connected || selectedFileKeys.length === 0) return;
    const chosen = filesEntries.filter(
      (en) => !en.isDir && selectedFileKeys.includes(en.id || en.path || en.name)
    );
    setSelectedFileKeys([]);
    if (!chosen.length) return;
    notify(`Streaming ${chosen.length} file(s) to Downloads/DroidLink...`);
    for (const en of chosen) {
      await api?.sendCommand('file_pull_req', {
        source: en.source || filesCategory,
        path: en.path || '',
        id: en.id || '',
        port: 8767,
      });
    }
  };

  const handleStreamActivePhoto = async () => {
    if (!activePhoto?.id || !connected) return;
    const res = await api?.sendCommand('photo_stream_req', { id: activePhoto.id, port: 8767 });
    notify(res?.ok ? `Streaming ${activePhoto.name} to Downloads/DroidLink...` : (res?.error || 'Could not stream photo'));
  };

  const handleDropFiles = async (e) => {
    if (!connected) {
      notify('Connect your phone first');
      return;
    }
    const droppedFiles = Array.from(e.dataTransfer?.files || []);
    if (!droppedFiles.length) return;
    const paths = droppedFiles
      .map((f) => (api?.getPathForFile ? api.getPathForFile(f) : f.path))
      .filter(Boolean);
    if (!paths.length) {
      notify('Could not read dropped file paths — use Send Files button.');
      return;
    }
    const res = await api?.sendFilePaths?.(paths);
    if (res?.ok) {
      const count = res.files?.length || paths.length;
      notify(count === 1 ? `Sending ${res.files[0].name}...` : `Sending ${count} files to phone...`);
      if (res.errors?.length) notify(`Skipped: ${res.errors[0]}`);
    } else {
      notify(res?.error || 'File drop failed');
    }
  };

  useEffect(() => {
    if (tab === 'photos' && connected && mediaSubTab === 'photos' && photos.length === 0 && !photosLoading) {
      handleLoadPhotos(0);
    }
    if (tab === 'photos' && connected && mediaSubTab === 'videos' && videos.length === 0 && !videosLoading) {
      handleLoadVideos(0);
    }
    if (tab === 'photos' && connected && mediaSubTab === 'files' && filesEntries.length === 0 && !filesLoading) {
      handleLoadFiles(filesCategory, filesPath);
    }
  }, [tab, connected, mediaSubTab]);

  useEffect(() => {
    if (tab !== 'photos' || mediaSubTab !== 'videos' || !connected || !videosHasMore || videosLoading) {
      return undefined;
    }
    const sentinel = videosSentinelRef.current;
    const root = photosScrollRef.current;
    if (!sentinel) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          handleLoadVideos(videos.length);
        }
      },
      { root, rootMargin: '260px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [tab, mediaSubTab, connected, videosHasMore, videosLoading, videos.length]);

  useEffect(() => {
    if (tab !== 'photos' || mediaSubTab !== 'photos' || !connected || !photosHasMore || photosLoading) {
      return undefined;
    }
    const sentinel = photosSentinelRef.current;
    const root = photosScrollRef.current;
    if (!sentinel) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          handleLoadPhotos(photos.length);
        }
      },
      { root, rootMargin: '260px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [tab, mediaSubTab, connected, photosHasMore, photosLoading, photos.length]);

  const handleToggleFindPhone = async () => {
    if (!connected) {
      notify('Connect your phone first');
      return;
    }
    const cmd = phoneRinging ? 'stop_ring' : 'ring_phone';
    const res = await api.sendCommand(cmd, {});
    if (res?.ok) {
      setPhoneRinging(!phoneRinging);
      notify(phoneRinging ? 'Stopped phone alarm' : 'Ringing phone at max volume (even on Silent)!');
    } else if (res?.error) {
      notify(res.error);
    }
  };

  const saveAndShareMacLocation = (coords) => {
    setMacLocation(coords);
    try {
      localStorage.setItem('droidlink_mac_loc', JSON.stringify(coords));
    } catch {
      // ignore
    }
    if (connected) {
      api?.sendCommand('mac_location', {
        ...coords,
        label: pairing?.name || 'Mac',
      });
    }
  };

  const handleLocatePhone = async () => {
    if (!connected) {
      notify('Connect your phone first');
      return;
    }
    setLocLoadingPhone(true);
    setPhoneLocError('');
    const res = await api?.sendCommand('location_req', {});
    if (res && !res.ok) {
      setLocLoadingPhone(false);
      notify(res.error);
    }
  };

  const handleLocateMac = async () => {
    setLocLoadingMac(true);
    const tryIpFallback = async () => {
      if (api?.locateMacIp) {
        const res = await api.locateMacIp();
        if (res?.ok) {
          saveAndShareMacLocation(res);
          notify(`Mac located (approx. ${res.city || 'IP'}) — click Pin Mac for exact spot!`);
          setLocLoadingMac(false);
          return;
        }
      }
      setLocLoadingMac(false);
      notify('Could not auto-locate Mac (offline?). Click Pin Mac or Same as Phone.');
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          saveAndShareMacLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy || 50,
            provider: 'mac-os',
            timestamp: pos.timestamp || Date.now(),
          });
          setLocLoadingMac(false);
          notify('Mac location updated & sent to phone!');
        },
        () => {
          tryIpFallback();
        },
        { enableHighAccuracy: true, timeout: 5000 }
      );
    } else {
      tryIpFallback();
    }
  };

  const handleOpenExternalMap = (lat, lng) => {
    const url = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
    if (api?.openExternal) {
      api.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  useEffect(() => {
    if (tab === 'map' && connected && !phoneLocation && !locLoadingPhone) {
      handleLocatePhone();
    }
  }, [tab, connected]);

  const handleSendClipboardToPhone = async (e) => {
    e?.preventDefault();
    if (!connected) {
      notify('Connect your phone first');
      return;
    }
    let text = clipText;
    if (!text && api?.readClipboard) {
      text = await api.readClipboard();
    }
    if (!text) {
      notify('Nothing copied on Mac clipboard yet');
      return;
    }
    const res = await api.sendCommand('clipboard_set', { text });
    if (res?.ok) {
      setClipText('');
    } else if (res?.error) {
      notify(res.error);
    }
  };

  const handleAdbDiscover = async () => {
    if (!api?.adbDiscover) return;
    setAdbStatus('Scanning local Wi-Fi...');
    const res = await api.adbDiscover();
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
      serial: adbEndpoint.trim() && /device connection\(s\) active|Connected:/i.test(adbStatus)
        ? adbEndpoint.trim()
        : undefined,
      turnScreenOff,
    });
    if (!res.ok) {
      notify(res.error);
    } else {
      notify(res.alreadyRunning ? 'scrcpy mirror is already open' : 'Launching Pro Screen-Off mirror (scrcpy)...');
    }
  };

  const handleStopScrcpy = async () => {
    await api.stopScrcpy();
    notify('scrcpy mirror stopped');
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
      notify('Tap "Start now" on your phone to begin.');
    }
  };

  const handleStopNativeMirror = async () => {
    const res = await api.sendCommand('stop_screen_share', {});
    if (res.ok) {
      setMirrorActive(false);
      notify('Screen mirror stopped');
    }
  };

  const connectedRef = useRef(connected);
  const touchEnabledRef = useRef(mirrorTouchEnabled);
  useEffect(() => {
    connectedRef.current = connected;
  }, [connected]);
  useEffect(() => {
    touchEnabledRef.current = mirrorTouchEnabled;
  }, [mirrorTouchEnabled]);

  const sendScreenInput = useCallback(async (payload) => {
    if (!connectedRef.current || !touchEnabledRef.current) return;
    await api?.sendCommand('screen_input', payload);
  }, [api]);

  const handleToggleMirrorAudio = async () => {
    const next = !mirrorAudioEnabled;
    setMirrorAudioEnabled(next);
    if (connected) {
      await api?.sendCommand('screen_audio', { enabled: next });
    }
    notify(next ? 'Phone app audio ON' : 'Phone app audio muted');
  };

  const handleRequestKeyframe = useCallback(() => {
    if (connectedRef.current) {
      api?.sendCommand('request_keyframe', {});
    }
  }, [api]);

  const handleSwitchDevice = async (deviceId) => {
    if (!api?.selectDevice || deviceId === activeDeviceId) return;
    const res = await api.selectDevice(deviceId);
    if (res?.ok) {
      setActiveDeviceId(deviceId);
      setMessages([]);
      setContacts([]);
      setCalls([]);
      setSims([]);
      setNotifications([]);
      setPhotos([]);
      setPhotosTotal(0);
      setVideos([]);
      setVideosTotal(0);
      setFilesEntries([]);
      setSelectedPhotoIds([]);
      setSelectedVideoIds([]);
      setSelectedFileKeys([]);
      setSelectedAddress('');
      notify(`Switched to ${res.clientInfo?.deviceName || 'phone'}`);
    } else if (res?.error) {
      notify(res.error);
    }
  };

  const handleSaveRelayUrl = async (e) => {
    e?.preventDefault();
    if (!api?.setRelayUrl) return;
    const res = await api.setRelayUrl(relayUrlDraft.trim());
    if (res?.ok) {
      setPairing(res.pairing);
      notify(res.relayUrl ? 'Remote link saved — reconnect to sync!' : 'Remote link turned OFF');
    } else {
      notify(res?.error || 'Invalid relay URL');
    }
  };

  const handleSaveDesktopName = async (e) => {
    e?.preventDefault();
    if (!api?.setDesktopName) return;
    const res = await api.setDesktopName(desktopNameDraft.trim());
    if (res?.ok) {
      setPairing(res.pairing);
      notify(`Mac renamed to "${res.name}"`);
    } else {
      notify(res?.error || 'Could not rename Mac');
    }
  };

  const handleSavePhoneName = async (e) => {
    e?.preventDefault();
    if (!api?.renameDevice || !activeDeviceId) return;
    const res = await api.renameDevice(activeDeviceId, phoneNameDraft.trim());
    if (res?.ok) {
      if (res.devices) setDevices(res.devices);
      setDeviceStatus((prev) => ({ ...prev, deviceName: res.name }));
      setPhoneNameDraft(res.name);
      notify(`Phone renamed to "${res.name}"`);
    } else {
      notify(res?.error || 'Could not rename phone');
    }
  };

  const qrHost = selectedHost || pairing?.host || '';
  const altHosts = (pairing?.addresses || [])
    .map((a) => a.address)
    .filter((addr) => addr && addr !== qrHost);
  const qrPayload = pairing
    ? JSON.stringify({
      host: qrHost,
      altHosts,
      port: pairing.port,
      token: pairing.token,
      name: pairing.name,
      relayUrl: pairing.relayUrl || '',
    })
    : '';

  const unreadSmsCount = messages.filter((m) => m.type === 'inbox' && !m.read).length;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <img src="./droidlink-logo.png" alt="DroidLink" className="brand-logo-img" />
          </div>
          <span>Droid<span className="brand-accent">Link</span></span>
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
          {devices.length > 1 && (
            <div className="device-switcher">
              {devices.map((d) => (
                <button
                  key={d.deviceId}
                  type="button"
                  className={`device-switch-pill ${d.deviceId === activeDeviceId ? 'active' : ''}`}
                  onClick={() => handleSwitchDevice(d.deviceId)}
                  title={d.deviceName}
                >
                  <span className="status-dot online" style={{ width: 6, height: 6 }} />
                  <span className="dash-preview">{d.deviceName}</span>
                  <span className="device-switch-tag">{d.transport === 'relay' ? 'Away' : 'Wi-Fi'}</span>
                </button>
              ))}
            </div>
          )}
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

        {tab === 'dashboard' && (
          <DashboardTab
            deviceStatus={deviceStatus}
            isLive={isLive}
            connected={connected}
            phoneRinging={phoneRinging}
            mediaState={mediaState}
            threads={threads}
            calls={calls}
            notifications={notifications}
            expandedNotifs={expandedNotifs}
            copiedOtp={copiedOtp}
            onSync={() => {
              api?.sendCommand('request_sync', {});
              notify('Syncing phone data...');
            }}
            onToggleFindPhone={handleToggleFindPhone}
            onSetTab={setTab}
            onSelectThread={setSelectedAddress}
            onCopy={handleCopy}
            onPlaceCall={handlePlaceCall}
            onToggleExpandNotif={toggleExpandNotif}
            onMediaControl={handleMediaControl}
            onSilentSync={() => api?.sendCommand('request_sync', {})}
          />
        )}

        {tab === 'messages' && (
          <MessagesTab
            contacts={contacts}
            newNumber={newNumber}
            setNewNumber={setNewNumber}
            matchingContacts={matchingContacts}
            threads={threads}
            activeAddress={activeAddress}
            activeThread={activeThread}
            draft={draft}
            setDraft={setDraft}
            isLive={isLive}
            copiedOtp={copiedOtp}
            onStartNewThread={handleStartNewThread}
            onOpenContactThread={openContactThread}
            onSelectAddress={setSelectedAddress}
            onPlaceCall={handlePlaceCall}
            onCopy={handleCopy}
            onSendSms={handleSendSms}
          />
        )}

        {tab === 'photos' && (
          <PhotosFilesTab
            connected={connected}
            api={api}
            mediaSubTab={mediaSubTab}
            setMediaSubTab={setMediaSubTab}
            photos={photos}
            photosTotal={photosTotal}
            photosHasMore={photosHasMore}
            photosPermOk={photosPermOk}
            photosLoading={photosLoading}
            selectedPhotoIds={selectedPhotoIds}
            setSelectedPhotoIds={setSelectedPhotoIds}
            videos={videos}
            videosTotal={videosTotal}
            videosHasMore={videosHasMore}
            videosPermOk={videosPermOk}
            videosLoading={videosLoading}
            selectedVideoIds={selectedVideoIds}
            setSelectedVideoIds={setSelectedVideoIds}
            filesCategory={filesCategory}
            filesPath={filesPath}
            filesParentPath={filesParentPath}
            filesEntries={filesEntries}
            filesAllGranted={filesAllGranted}
            filesPermNeeded={filesPermNeeded}
            filesLoading={filesLoading}
            filesError={filesError}
            selectedFileKeys={selectedFileKeys}
            setSelectedFileKeys={setSelectedFileKeys}
            transfers={transfers}
            onClearFinishedTransfers={() => setTransfers((prev) => prev.filter((t) => !t.done))}
            photosScrollRef={photosScrollRef}
            photosSentinelRef={photosSentinelRef}
            videosSentinelRef={videosSentinelRef}
            onLoadPhotos={handleLoadPhotos}
            onLoadVideos={handleLoadVideos}
            onLoadFiles={handleLoadFiles}
            onOpenDownloads={handleOpenDownloads}
            onSendFileToPhone={handleSendFileToPhone}
            onDropFiles={handleDropFiles}
            onDownloadSelectedVideos={handleDownloadSelectedVideos}
            onDownloadSelectedPhotos={handleDownloadSelectedPhotos}
            onDownloadSelectedFiles={handleDownloadSelectedFiles}
            onRevealFile={handleRevealFile}
            onTogglePhotoSelected={togglePhotoSelected}
            onOpenPhoto={handleOpenPhoto}
            onToggleVideoSelected={toggleVideoSelected}
            onOpenVideo={handleOpenVideo}
            onOpenFolderEntry={handleOpenFolderEntry}
            onToggleFileSelected={toggleFileSelected}
            onPullSingleFile={handlePullSingleFile}
          />
        )}

        {tab === 'notifications' && (
          <NotificationsTab
            mediaState={mediaState}
            deviceName={deviceStatus.deviceName}
            notifications={notifications}
            expandedNotifs={expandedNotifs}
            replyDrafts={replyDrafts}
            setReplyDrafts={setReplyDrafts}
            copiedOtp={copiedOtp}
            onMediaControl={handleMediaControl}
            onCopy={handleCopy}
            onSilentSync={() => api?.sendCommand('request_sync', {})}
            onToggleExpandNotif={toggleExpandNotif}
            onDismissNotif={handleDismissNotif}
            onReplyNotif={handleReplyNotif}
          />
        )}

        {tab === 'contacts' && (
          <ContactsTab
            contacts={contacts}
            filteredContacts={filteredContacts}
            contactSearch={contactSearch}
            setContactSearch={setContactSearch}
            connected={connected}
            onSync={handleSync}
            onSelectContact={setSelectedContact}
            onMessageContact={(c) => {
              openContactThread(c.name, c.number);
              setTab('messages');
            }}
            onCallContact={(c) => handlePlaceCall(c.number, c.name)}
          />
        )}

        {tab === 'calls' && (
          <CallsTab
            dialNumber={dialNumber}
            setDialNumber={setDialNumber}
            callSearchMatches={callSearchMatches}
            isLive={isLive}
            calls={calls}
            lookupContactLabel={lookupContactLabel}
            onPlaceCall={handlePlaceCall}
          />
        )}

        {tab === 'map' && (
          <div className="content scrollable">
            <DeviceMapCard
              connected={connected}
              phoneName={deviceStatus.deviceName}
              macName={pairing?.name || 'Mac'}
              phoneLocation={phoneLocation}
              macLocation={macLocation}
              phoneLocError={phoneLocError}
              locLoadingPhone={locLoadingPhone}
              locLoadingMac={locLoadingMac}
              phoneRinging={phoneRinging}
              onLocatePhone={handleLocatePhone}
              onLocateMac={handleLocateMac}
              onPinMacCoords={(coords) => {
                saveAndShareMacLocation(coords);
                notify('Mac pin saved & sent to phone!');
              }}
              onRingPhone={handleToggleFindPhone}
              onOpenMaps={handleOpenExternalMap}
            />
          </div>
        )}

        {tab === 'screen' && (
          <ScreenControlTab
            api={api}
            connected={connected}
            screenMode={screenMode}
            setScreenMode={setScreenMode}
            mirrorActive={mirrorActive}
            mirrorTouchEnabled={mirrorTouchEnabled}
            mirrorAudioAvailable={mirrorAudioAvailable}
            mirrorAudioEnabled={mirrorAudioEnabled}
            mirrorMeta={mirrorMeta}
            phoneRinging={phoneRinging}
            clipText={clipText}
            setClipText={setClipText}
            tools={tools}
            turnScreenOff={turnScreenOff}
            setTurnScreenOff={setTurnScreenOff}
            scrcpyRunning={scrcpyRunning}
            adbEndpoint={adbEndpoint}
            setAdbEndpoint={setAdbEndpoint}
            adbStatus={adbStatus}
            adbPairEndpoint={adbPairEndpoint}
            setAdbPairEndpoint={setAdbPairEndpoint}
            adbPairCode={adbPairCode}
            setAdbPairCode={setAdbPairCode}
            adbPairStatus={adbPairStatus}
            adbDevices={adbDevices}
            onMirrorMeta={handleMirrorMeta}
            onMirrorActiveChange={handleMirrorActiveChange}
            onScreenInput={sendScreenInput}
            onRequestKeyframe={handleRequestKeyframe}
            onNotify={notify}
            onToggleMirrorAudio={handleToggleMirrorAudio}
            onStopNativeMirror={handleStopNativeMirror}
            onStartNativeMirror={handleStartNativeMirror}
            onToggleFindPhone={handleToggleFindPhone}
            onSendClipboardToPhone={handleSendClipboardToPhone}
            onLaunchScrcpy={handleLaunchScrcpy}
            onStopScrcpy={handleStopScrcpy}
            onAdbDiscover={handleAdbDiscover}
            onAdbConnect={handleAdbConnect}
            onAdbPair={handleAdbPair}
          />
        )}

        {tab === 'pair' && (
          <PairTab
            api={api}
            pairing={pairing}
            qrHost={qrHost}
            qrPayload={qrPayload}
            selectedHost={selectedHost}
            setSelectedHost={setSelectedHost}
            connected={connected}
            activeDeviceId={activeDeviceId}
            devices={devices}
            clientInfo={clientInfo}
            desktopNameDraft={desktopNameDraft}
            setDesktopNameDraft={setDesktopNameDraft}
            phoneNameDraft={phoneNameDraft}
            setPhoneNameDraft={setPhoneNameDraft}
            relayUrlDraft={relayUrlDraft}
            setRelayUrlDraft={setRelayUrlDraft}
            relayStatus={relayStatus}
            allowRemoteFiles={allowRemoteFiles}
            setAllowRemoteFiles={setAllowRemoteFiles}
            keepAwake={keepAwake}
            setKeepAwake={setKeepAwake}
            launchAtLogin={launchAtLogin}
            setLaunchAtLogin={setLaunchAtLogin}
            isPackaged={isPackaged}
            onSaveDesktopName={handleSaveDesktopName}
            onSavePhoneName={handleSavePhoneName}
            onSaveRelayUrl={handleSaveRelayUrl}
            onRotateToken={handleRotateToken}
            onRotatePairCode={handleRotatePairCode}
            onCopy={handleCopy}
            onNotify={notify}
          />
        )}
      </main>

      {simPicker && (
        <div className="modal-backdrop" onClick={() => setSimPicker(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 style={{ fontSize: 15 }}>
                {simPicker.mode === 'sms' ? 'Choose SIM to send SMS' : 'Choose SIM to call'}
              </h3>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                {simPicker.contactName || simPicker.number}
                {simPicker.contactName && simPicker.contactName !== simPicker.number ? ` · ${simPicker.number}` : ''}
              </p>
            </div>
            <div className="stack-sm">
              {sims.map((sim) => (
                <button
                  key={`${sim.slotIndex}-${sim.subscriptionId}`}
                  className="sim-option"
                  onClick={() =>
                    simPicker.mode === 'sms'
                      ? executeSendSms(simPicker.number, simPicker.body, simPicker.contactName, sim)
                      : executePlaceCall(simPicker.number, simPicker.contactName, sim)
                  }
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

      {pairRequest && (
        <div className="modal-backdrop">
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="dash-hero-icon" style={{ width: 42, height: 42, borderRadius: 12 }}>
                <img src="./droidlink-logo.png" alt="DroidLink" className="brand-logo-img" />
              </div>
              <div>
                <h3 style={{ fontSize: 15 }}>Allow device on Wi-Fi?</h3>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  <strong>{pairRequest.deviceName}</strong> ({pairRequest.remoteIp})
                </p>
              </div>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Approving links this phone automatically with no QR code needed — future reconnects on Wi-Fi or Tailscale will be instant.
            </p>
            <div className="row-sm">
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => handleRespondPair(true)}>
                Allow &amp; Trust
              </button>
              <button className="btn btn-danger" style={{ flex: 1 }} onClick={() => handleRespondPair(false)}>
                Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {activePhoto && (
        <PhotoLightbox
          photo={activePhoto}
          indexLabel={activePhotoIndex >= 0 ? `${activePhotoIndex + 1} / ${photosTotal || photos.length}` : ''}
          hasPrev={activePhotoIndex > 0}
          hasNext={activePhotoIndex >= 0 && activePhotoIndex < photos.length - 1}
          onPrev={() => handleStepPhoto(-1)}
          onNext={() => handleStepPhoto(1)}
          connected={connected}
          transfer={transfers.find(
            (t) =>
              t.direction === 'to_mac' &&
              (t.name === activePhoto.name ||
                (t.name || '').startsWith(activePhoto.name.replace(/\.[^.]+$/, '') + ' ('))
          )}
          onStreamOriginal={handleStreamActivePhoto}
          onRevealFile={handleRevealFile}
          onSave={handleSaveActivePhoto}
          onClose={() => setActivePhoto(null)}
        />
      )}

      {activeVideo && (
        <VideoLightbox
          video={activeVideo}
          indexLabel={activeVideoIndex >= 0 ? `${activeVideoIndex + 1} / ${videoEntries.length}` : ''}
          hasPrev={activeVideoIndex > 0}
          hasNext={activeVideoIndex >= 0 && activeVideoIndex < videoEntries.length - 1}
          onPrev={() => handleStepVideo(-1)}
          onNext={() => handleStepVideo(1)}
          onSave={handleSaveActiveVideo}
          onReveal={handleRevealFile}
          onClose={handleCloseVideo}
        />
      )}

      <ContactDetailsModal
        contact={selectedContact}
        messages={messages}
        calls={calls}
        copiedOtp={copiedOtp}
        onCopy={handleCopy}
        onClose={() => setSelectedContact(null)}
        onCall={(c) => {
          setSelectedContact(null);
          handlePlaceCall(c.number, c.name);
        }}
        onMessage={(c) => {
          setSelectedContact(null);
          openContactThread(c.name, c.number);
          setTab('messages');
        }}
      />

      {toast && <div className="toast">{toast}</div>}
      <SplashOverlay />
    </div>
  );
}
