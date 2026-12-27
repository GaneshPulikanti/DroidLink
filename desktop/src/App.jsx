import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BatteryCharging,
  Bluetooth,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Delete,
  Download,
  File as FileIcon,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  MonitorSmartphone,
  Music,
  Pause,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Play,
  QrCode,
  RefreshCw,
  Send,
  SkipBack,
  SkipForward,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Volume1,
  Volume2,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import H264ScreenCanvas from './H264ScreenCanvas.jsx';
import MusicPlayerCard from './MusicPlayerCard.jsx';
import DeviceMapCard from './DeviceMapCard.jsx';
import PhotoLightbox from './PhotoLightbox.jsx';
import VideoLightbox from './VideoLightbox.jsx';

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
    key: 'n-gmail',
    appName: 'Gmail',
    packageName: 'com.google.android.gm',
    title: 'Your Google Verification Code',
    subText: 'ganesh@example.com',
    text: 'Use 739104 to verify your sign-in from a new device...',
    fullText:
      'Hi Ganesh,\n\nWe noticed a sign-in attempt on your account.\nYour one-time verification code is: 739104\n\nThis code expires in 10 minutes. If this wasn\'t you, please review your security activity right away.',
    expandable: true,
    otpCode: '739104',
    time: Date.now() - 2 * 60 * 1000,
    canReply: false,
  },
  {
    key: 'n1',
    appName: 'WhatsApp',
    packageName: 'com.whatsapp',
    title: 'Arjun',
    text: 'Are we pushing the React project tonight?',
    fullText: 'Are we pushing the React project tonight?',
    expandable: false,
    time: Date.now() - 3 * 60 * 1000,
    canReply: true,
    replyLabel: 'Reply',
  },
  {
    key: 'n2',
    appName: 'Gmail',
    packageName: 'com.google.android.gm',
    title: 'GitHub',
    subText: 'noreply@github.com',
    text: 'New sign-in detected on macOS...',
    fullText:
      'Hey GaneshPulikanti,\n\nA new sign-in to your GitHub account was detected from macOS.\nIf this was you, you can safely ignore this email.',
    expandable: true,
    time: Date.now() - 18 * 60 * 1000,
    canReply: false,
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

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${n} B`;
}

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
  const [selectedContact, setSelectedContact] = useState(null); // { name, number }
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
  const [simPicker, setSimPicker] = useState(null); // { mode: 'call'|'sms', number, contactName, body? }
  const [callState, setCallState] = useState({ state: 'idle', number: '', contactName: '' });
  const [callAudioRoute, setCallAudioRoute] = useState('earpiece');
  const [callMuted, setCallMuted] = useState(false);
  const [dialNumber, setDialNumber] = useState('');

  // Native MediaProjection hardware H.264 screen mirroring (zero Developer Options)
  const [mirrorActive, setMirrorActive] = useState(false);
  const [mirrorTouchEnabled, setMirrorTouchEnabled] = useState(false);
  const [mirrorAudioAvailable, setMirrorAudioAvailable] = useState(false);
  const [mirrorAudioEnabled, setMirrorAudioEnabled] = useState(true);
  const [mirrorMeta, setMirrorMeta] = useState({ width: 0, height: 0, fps: 0 });
  const [screenMode, setScreenMode] = useState('native'); // 'native' | 'scrcpy'

  // Forgotten-phone tools (100% screen-OFF, zero Developer Options)
  const [phoneRinging, setPhoneRinging] = useState(false);
  const [clipText, setClipText] = useState('');
  const [pairRequest, setPairRequest] = useState(null); // { requestId, deviceName, remoteIp }

  // Live Both-Device Location Map (saved locally as Last Known Location)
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

  // Remote Photos Gallery & File Transfer (100% screen-OFF)
  const [photos, setPhotos] = useState([]);
  const [photosTotal, setPhotosTotal] = useState(0);
  const [photosHasMore, setPhotosHasMore] = useState(false);
  const [photosPermOk, setPhotosPermOk] = useState(true);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [activePhoto, setActivePhoto] = useState(null); // { id, name, mimeType, thumb, data?, loading? }
  const [activeVideo, setActiveVideo] = useState(null); // { streamId, url, entry, name, size, transferred, total, ready, error, savedPath }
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
  const [mediaSubTab, setMediaSubTab] = useState('photos'); // 'photos' | 'videos' | 'files'
  const [filesCategory, setFilesCategory] = useState('storage'); // 'storage' | 'downloads' | 'videos' | 'audio'
  const [filesPath, setFilesPath] = useState('');
  const [filesParentPath, setFilesParentPath] = useState('');
  const [filesEntries, setFilesEntries] = useState([]);
  const [filesAllGranted, setFilesAllGranted] = useState(true);
  const [filesPermNeeded, setFilesPermNeeded] = useState(false);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState('');
  const [selectedFileKeys, setSelectedFileKeys] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragCounterRef = useRef(0);
  const photosScrollRef = useRef(null);
  const photosSentinelRef = useRef(null);
  const videosSentinelRef = useRef(null);

  // Optional Pro Screen-Off Mode (scrcpy -S via Wireless Debugging / USB)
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
      setScrcpyRunning(Boolean(s.scrcpyRunning));
      if (s.connected) {
        if (s.clientInfo?.deviceName) {
          setDeviceStatus((prev) => ({ ...prev, deviceName: s.clientInfo.deviceName }));
        }
        // Re-sync messages, call logs, notifications & media on every renderer load / Cmd+R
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
          // Wipe all sample demo data the instant a real phone connects
          setDemoMode(false);
          setMessages([]);
          setContacts([]);
          setCalls([]);
          setSims([]);
          setSelectedAddress('');
          setMediaState({ active: false, title: '', artist: '', appName: '', isPlaying: false });
        }
        // Reset active notifications so stale dismissed items never linger after reconnect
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
      // Ignore background phones' UI state lists so switching phones stays clean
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
        case 'contacts_list':
          if (Array.isArray(payload.contacts)) {
            setContacts(payload.contacts);
          }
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
          if (Array.isArray(payload.calls)) {
            setCalls(payload.calls);
          }
          break;
        case 'screen_status':
          setMirrorActive(Boolean(payload.active));
          if (typeof payload.touchEnabled === 'boolean') {
            setMirrorTouchEnabled(payload.touchEnabled);
          }
          if (typeof payload.audioAvailable === 'boolean') {
            setMirrorAudioAvailable(payload.audioAvailable);
          }
          if (typeof payload.audioEnabled === 'boolean') {
            setMirrorAudioEnabled(payload.audioEnabled);
          }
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
            // Preserve cached cover art if Android omitted unchanged image bytes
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
        default:
          break;
      }
    });

    return () => {
      offStatus();
      offScrcpy();
      offFileProgress();
      offRelay();
      offEvent();
    };
  }, [api, upsertTransfer]);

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

    const payload = {
      requestId: tempMsg.id,
      address: target,
      body: text,
    };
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

  const formatVideoDuration = (ms) => {
    const totalSec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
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
      // Pre-fetch next batch when nearing the end
      if (delta > 0 && nextIdx >= photos.length - 4 && photosHasMore && !photosLoading) {
        handleLoadPhotos(photos.length);
      }
    }
  };

  const isVideoEntry = (en) => {
    if (!en || en.isDir) return false;
    const mime = (en.mimeType || '').toLowerCase();
    if (mime.startsWith('video/')) return true;
    return /\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(en.name || '');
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
      notify('Please restart the Mac app (npm run dev) to enable video playback.');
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
      notify('Please restart the Mac app (npm run dev) to enable Open Folder & fast file transfers.');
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

  const handleDropZoneDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDraggingFiles(true);
    }
  };

  const handleDropZoneDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDraggingFiles(false);
    }
  };

  const handleDropZoneDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDropZoneDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingFiles(false);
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

  // Auto-load next batch of videos smoothly as the user scrolls near the bottom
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

  // Auto-load next batch of photos smoothly as the user scrolls near the bottom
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
      // Let main.cjs auto-discover fresh port unless user just confirmed a live connection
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
          <div className="content scrollable">
            <div className="dash-hero card">
              <div className="row-sm" style={{ gap: 14 }}>
                <div className="dash-hero-icon">
                  <img src="./droidlink-logo.png" alt="DroidLink" className="brand-logo-img" />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{deviceStatus.deviceName}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {isLive
                      ? `${deviceStatus.batteryLevel}% ${deviceStatus.isCharging ? '· Charging' : '· Battery'} · ${deviceStatus.networkType || 'Online'}`
                      : 'Pair your Android phone to view live SMS, calls, emails & music'}
                  </div>
                </div>
              </div>
              <div className="row-sm" style={{ flexWrap: 'wrap' }}>
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    api?.sendCommand('request_sync', {});
                    notify('Syncing phone data...');
                  }}
                  disabled={!connected}
                >
                  <RefreshCw size={13} /> Sync
                </button>
                <button
                  className={`btn btn-sm ${phoneRinging ? 'btn-danger' : ''}`}
                  onClick={handleToggleFindPhone}
                  disabled={!connected}
                >
                  <Bell size={13} /> {phoneRinging ? 'Stop Ring' : 'Find Phone'}
                </button>
                <button className="btn btn-sm" onClick={() => setTab('screen')}>
                  <MonitorSmartphone size={13} /> Screen Control
                </button>
              </div>
            </div>

            {mediaState.active && (
              <MusicPlayerCard
                media={mediaState}
                deviceName={deviceStatus.deviceName}
                onControl={handleMediaControl}
                onCopyInfo={(text) => text && handleCopy(text)}
                onSync={() => api?.sendCommand('request_sync', {})}
                style={{ marginTop: 16 }}
              />
            )}

            <div className="dash-grid" style={{ marginTop: 14 }}>
              <div className="card stack-sm">
                <div className="device-row">
                  <h3 style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <MessageSquare size={14} /> Recent Messages
                  </h3>
                  <button className="btn btn-sm" onClick={() => setTab('messages')}>View all</button>
                </div>
                {threads.length === 0 ? (
                  <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No messages synced yet.</p>
                ) : (
                  threads.slice(0, 4).map((t) => (
                    <div
                      key={t.address}
                      className="dash-item"
                      onClick={() => {
                        setSelectedAddress(t.address);
                        setTab('messages');
                      }}
                    >
                      <div className="device-row">
                        <span style={{ fontWeight: 600, fontSize: 13 }}>{t.contactName}</span>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatTime(t.latest.date)}</span>
                      </div>
                      <div className="dash-preview">{t.latest.body}</div>
                      {t.latest.otpCode && (
                        <button
                          className="otp-chip"
                          style={{ marginTop: 4 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopy(t.latest.otpCode);
                          }}
                        >
                          {copiedOtp === t.latest.otpCode ? <Check size={11} /> : <Copy size={11} />}
                          OTP {t.latest.otpCode}
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="card stack-sm">
                <div className="device-row">
                  <h3 style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Phone size={14} /> Recent Calls
                  </h3>
                  <button className="btn btn-sm" onClick={() => setTab('calls')}>View all</button>
                </div>
                {calls.length === 0 ? (
                  <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No recent calls synced yet.</p>
                ) : (
                  calls.slice(0, 4).map((c) => {
                    const Icon =
                      c.type === 'missed'
                        ? PhoneMissed
                        : c.type === 'outgoing'
                          ? PhoneOutgoing
                          : PhoneIncoming;
                    return (
                      <div key={c.id} className="dash-item device-row">
                        <div className="row-sm" style={{ minWidth: 0 }}>
                          <Icon size={14} color={c.type === 'missed' ? '#f87171' : '#8ab4ff'} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 13 }} className="dash-preview">
                              {c.contactName || c.number}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {c.type} · {formatTime(c.date)}
                            </div>
                          </div>
                        </div>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => handlePlaceCall(c.number, c.contactName || '')}
                        >
                          <Phone size={11} /> Call
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="card stack-sm">
                <div className="device-row">
                  <h3 style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Bell size={14} /> Recent Notifications
                  </h3>
                  <button className="btn btn-sm" onClick={() => setTab('notifications')}>View all</button>
                </div>
                {notifications.length === 0 ? (
                  <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No active notifications.</p>
                ) : (
                  notifications.slice(0, 4).map((n) => {
                    const full = n.fullText || n.text || '';
                    const canExpand = Boolean(n.expandable || full.length > 95 || full.includes('\n'));
                    const isOpen = Boolean(expandedNotifs[n.key]);
                    return (
                      <div key={n.key} className="dash-item">
                        <div className="device-row">
                          <span className="notif-app" style={{ margin: 0 }}>
                            {n.appName || n.packageName} · {formatTime(n.time)}
                          </span>
                          {canExpand && (
                            <button
                              className="icon-toggle-btn"
                              title={isOpen ? 'Collapse' : 'Expand full notification'}
                              onClick={() => toggleExpandNotif(n.key)}
                            >
                              {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                          )}
                        </div>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{n.title}</div>
                        <div className={isOpen ? 'notif-full-text' : 'dash-preview'}>
                          {isOpen ? full : (n.text || full)}
                        </div>
                        {n.otpCode && (
                          <button
                            className="otp-chip"
                            style={{ marginTop: 4 }}
                            onClick={() => handleCopy(n.otpCode)}
                          >
                            {copiedOtp === n.otpCode ? <Check size={11} /> : <Copy size={11} />}
                            OTP {n.otpCode}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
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
                    placeholder={contacts.length > 0 ? `Search ${contacts.length} contacts or number...` : 'New SMS number...'}
                    value={newNumber}
                    onChange={(e) => setNewNumber(e.target.value)}
                  />
                  <button className="btn btn-sm" type="submit">
                    +
                  </button>
                </form>
                {matchingContacts.length > 0 && (
                  <div style={{ borderBottom: '1px solid var(--border)', background: 'rgba(255, 244, 232, 0.7)' }}>
                    {matchingContacts.map((c) => (
                      <div
                        key={`${c.name}-${c.number}`}
                        className="thread-item"
                        style={{ padding: '9px 14px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                        onClick={() => openContactThread(c.name, c.number)}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="thread-sender">{c.name}</div>
                          <div className="thread-preview">{c.number}</div>
                        </div>
                        <button
                          className="btn btn-sm"
                          type="button"
                          title={`Call ${c.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePlaceCall(c.number, c.name);
                          }}
                        >
                          <Phone size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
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

        {tab === 'photos' && (
          <div
            ref={photosScrollRef}
            className={`content scrollable dropzone-wrap ${isDraggingFiles ? 'drag-active' : ''}`}
            onDragEnter={handleDropZoneDragEnter}
            onDragLeave={handleDropZoneDragLeave}
            onDragOver={handleDropZoneDragOver}
            onDrop={handleDropZoneDrop}
          >
            {isDraggingFiles && (
              <div className="dropzone-overlay">
                <Upload size={34} />
                <div style={{ fontSize: 16, fontWeight: 700 }}>Drop files to send to your phone</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Streams straight over Wi-Fi / Tailscale · No size limit · Works with screen OFF
                </div>
              </div>
            )}

            <div className="card" style={{ marginBottom: 14 }}>
              <div className="device-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: 15 }}>Phone Photos &amp; Files</h3>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {connected
                      ? 'Drag & drop files here to send · Multi-select to download · Works with screen OFF'
                      : 'Connect your phone to browse photos, folders, or stream large files'}
                  </div>
                </div>
                <div className="row-sm" style={{ flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-sm"
                    onClick={() =>
                      mediaSubTab === 'photos'
                        ? handleLoadPhotos(0)
                        : mediaSubTab === 'videos'
                          ? handleLoadVideos(0)
                          : handleLoadFiles(filesCategory, filesPath)
                    }
                    disabled={
                      !connected ||
                      (mediaSubTab === 'photos' ? photosLoading : mediaSubTab === 'videos' ? videosLoading : filesLoading)
                    }
                  >
                    <RefreshCw size={13} /> Refresh
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={handleOpenDownloads}
                    title="Open ~/Downloads/DroidLink"
                  >
                    <FolderOpen size={13} /> Open Folder
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => api?.sendCommand('clipboard_get', {})}
                    disabled={!connected}
                  >
                    <Copy size={13} /> Pull Clipboard
                  </button>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={handleSendFileToPhone}
                    disabled={!connected}
                  >
                    <Upload size={13} /> Send Files to Phone
                  </button>
                </div>
              </div>

              <div className="row-sm" style={{ marginTop: 12, flexWrap: 'wrap', justifyContent: 'space-between' }}>
                <div className="row-sm">
                  <button
                    className={`btn btn-sm ${mediaSubTab === 'photos' ? 'btn-primary' : ''}`}
                    onClick={() => setMediaSubTab('photos')}
                  >
                    <ImageIcon size={13} /> Photos {photosTotal > 0 ? `(${photosTotal})` : ''}
                  </button>
                  <button
                    className={`btn btn-sm ${mediaSubTab === 'videos' ? 'btn-primary' : ''}`}
                    onClick={() => setMediaSubTab('videos')}
                  >
                    <Film size={13} /> Videos {videosTotal > 0 ? `(${videosTotal})` : ''}
                  </button>
                  <button
                    className={`btn btn-sm ${mediaSubTab === 'files' ? 'btn-primary' : ''}`}
                    onClick={() => setMediaSubTab('files')}
                  >
                    <Folder size={13} /> Phone Files
                  </button>
                </div>

                {mediaSubTab === 'videos' && videos.length > 0 && (
                  <div className="row-sm">
                    <button
                      className="btn btn-sm"
                      onClick={() =>
                        setSelectedVideoIds(
                          selectedVideoIds.length === videos.length ? [] : videos.map((v) => v.id)
                        )
                      }
                    >
                      {selectedVideoIds.length === videos.length ? 'Clear Selection' : `Select All (${videos.length})`}
                    </button>
                    {selectedVideoIds.length > 0 && (
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={handleDownloadSelectedVideos}
                      >
                        <Download size={13} /> Download Selected ({selectedVideoIds.length})
                      </button>
                    )}
                  </div>
                )}

                {mediaSubTab === 'photos' && photos.length > 0 && (
                  <div className="row-sm">
                    <button
                      className="btn btn-sm"
                      onClick={() =>
                        setSelectedPhotoIds(
                          selectedPhotoIds.length === photos.length ? [] : photos.map((p) => p.id)
                        )
                      }
                    >
                      {selectedPhotoIds.length === photos.length ? 'Clear Selection' : `Select All (${photos.length})`}
                    </button>
                    {selectedPhotoIds.length > 0 && (
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={handleDownloadSelectedPhotos}
                      >
                        <Download size={13} /> Download Selected ({selectedPhotoIds.length})
                      </button>
                    )}
                  </div>
                )}

                {mediaSubTab === 'files' && selectedFileKeys.length > 0 && (
                  <div className="row-sm">
                    <button className="btn btn-sm" onClick={() => setSelectedFileKeys([])}>
                      Clear
                    </button>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={handleDownloadSelectedFiles}
                    >
                      <Download size={13} /> Download Selected ({selectedFileKeys.length})
                    </button>
                  </div>
                )}
              </div>
            </div>

            {transfers.length > 0 && (
              <div className="card stack-sm" style={{ marginBottom: 16 }}>
                <div className="device-row">
                  <h3 style={{ fontSize: 14 }}>Live Transfers</h3>
                  <button
                    className="btn btn-sm"
                    onClick={() => setTransfers((prev) => prev.filter((t) => !t.done))}
                  >
                    Clear Finished
                  </button>
                </div>
                <div className="transfer-list">
                  {transfers.map((t) => {
                    const total = Number(t.total) || 0;
                    const doneBytes = Number(t.transferred) || 0;
                    const pct = t.done && !t.error
                      ? 100
                      : total > 0
                        ? Math.min(99, Math.round((doneBytes / total) * 100))
                        : 0;
                    return (
                      <div key={t.transferId} className="transfer-row">
                        <div className="device-row" style={{ gap: 8 }}>
                          <div className="row-sm" style={{ minWidth: 0, flex: 1 }}>
                            <span className={`transfer-dir ${t.direction === 'to_phone' ? 'out' : 'in'}`}>
                              {t.direction === 'to_phone' ? 'Mac → Phone' : 'Phone → Mac'}
                            </span>
                            <span className="dash-preview" style={{ fontWeight: 600, fontSize: 13 }}>
                              {t.name}
                            </span>
                          </div>
                          <span style={{ fontSize: 11.5, color: t.error ? '#b91c1c' : 'var(--text-muted)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span>
                              {t.error
                                ? `Error: ${t.error}`
                                : total > 0
                                  ? `${formatBytes(doneBytes)} / ${formatBytes(total)} · ${pct}%`
                                  : t.done
                                    ? `${formatBytes(doneBytes)} · Done`
                                    : formatBytes(doneBytes)}
                            </span>
                            {t.done && !t.error && t.direction === 'to_mac' && (
                              <button
                                className="btn btn-sm"
                                style={{ padding: '2px 8px', fontSize: 11 }}
                                onClick={() => handleRevealFile(t.savedPath)}
                              >
                                Show in Finder
                              </button>
                            )}
                          </span>
                        </div>
                        <div className="transfer-track">
                          <div
                            className={`transfer-fill ${t.error ? 'err' : t.done ? 'done' : ''}`}
                            style={{ width: `${Math.max(t.done ? 100 : 2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {mediaSubTab === 'photos' ? (
              !photosPermOk ? (
                <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
                  <ImageIcon size={32} />
                  <h3>Photos Permission Needed</h3>
                  <p style={{ fontSize: 13, maxWidth: 360 }}>
                    Open <strong>DroidLink</strong> on your phone and tap <strong>SMS, Call &amp; Camera</strong> inside <strong>SETUP</strong> to allow reading photos.
                  </p>
                  <button className="btn btn-primary btn-sm" onClick={() => handleLoadPhotos(0)}>
                    Retry
                  </button>
                </div>
              ) : photos.length === 0 ? (
                <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
                  <ImageIcon size={32} />
                  <h3>{photosLoading ? 'Loading photos from phone...' : 'No photos loaded yet'}</h3>
                  <p style={{ fontSize: 13 }}>
                    {connected ? 'Click Refresh to pull recent photos from your phone.' : 'Connect your phone over Wi-Fi or Tailscale first.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="photo-grid">
                    {photos.map((p) => {
                      const isSel = selectedPhotoIds.includes(p.id);
                      return (
                        <div
                          key={p.id}
                          className={`photo-tile ${isSel ? 'selected' : ''}`}
                          onClick={(e) => (selectedPhotoIds.length > 0 ? togglePhotoSelected(p.id, e) : handleOpenPhoto(p))}
                          title={p.name}
                          role="button"
                          tabIndex={0}
                        >
                          <button
                            type="button"
                            className={`photo-check ${isSel ? 'checked' : ''}`}
                            onClick={(e) => togglePhotoSelected(p.id, e)}
                            title={isSel ? 'Unselect' : 'Select for batch download'}
                          >
                            {isSel && <Check size={12} strokeWidth={3} />}
                          </button>
                          {p.thumb ? (
                            <img
                              src={`data:image/jpeg;base64,${p.thumb}`}
                              alt={p.name}
                              className="photo-thumb"
                              loading="lazy"
                            />
                          ) : (
                            <div className="photo-thumb-fallback">
                              <ImageIcon size={22} />
                            </div>
                          )}
                          <span className="photo-caption">{p.name}</span>
                        </div>
                      );
                    })}
                  </div>
                  {photosHasMore && (
                    <div
                      ref={photosSentinelRef}
                      style={{
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        gap: 8,
                        marginTop: 18,
                        padding: '10px 0',
                        fontSize: 12.5,
                        color: 'var(--text-muted)',
                      }}
                    >
                      <RefreshCw size={13} />
                      <span>
                        {photosLoading
                          ? 'Loading more photos...'
                          : `Scroll for more (${photosTotal - photos.length} remaining)`}
                      </span>
                    </div>
                  )}
                </>
              )
            ) : mediaSubTab === 'videos' ? (
              !videosPermOk ? (
                <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
                  <Film size={32} />
                  <h3>Videos Permission Needed</h3>
                  <p style={{ fontSize: 13, maxWidth: 360 }}>
                    Open <strong>DroidLink</strong> on your phone and tap <strong>SMS, Call &amp; Camera</strong> inside <strong>SETUP</strong> to allow reading videos.
                  </p>
                  <button className="btn btn-primary btn-sm" onClick={() => handleLoadVideos(0)}>
                    Retry
                  </button>
                </div>
              ) : videos.length === 0 ? (
                <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
                  <Film size={32} />
                  <h3>{videosLoading ? 'Loading videos from phone...' : 'No videos loaded yet'}</h3>
                  <p style={{ fontSize: 13 }}>
                    {connected
                      ? 'Click Refresh to pull videos with thumbnails from your phone (also make sure the latest APK is installed).'
                      : 'Connect your phone over Wi-Fi or Tailscale first.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="photo-grid">
                    {videos.map((v) => {
                      const isSel = selectedVideoIds.includes(v.id);
                      return (
                        <div
                          key={v.id}
                          className={`photo-tile ${isSel ? 'selected' : ''}`}
                          onClick={(e) => (selectedVideoIds.length > 0 ? toggleVideoSelected(v.id, e) : handleOpenVideo(v))}
                          title={v.name}
                          role="button"
                          tabIndex={0}
                        >
                          <button
                            type="button"
                            className={`photo-check ${isSel ? 'checked' : ''}`}
                            onClick={(e) => toggleVideoSelected(v.id, e)}
                            title={isSel ? 'Unselect' : 'Select for batch download'}
                          >
                            {isSel && <Check size={12} strokeWidth={3} />}
                          </button>
                          {v.thumb ? (
                            <img
                              src={`data:image/jpeg;base64,${v.thumb}`}
                              alt={v.name}
                              className="photo-thumb"
                              loading="lazy"
                            />
                          ) : (
                            <div className="photo-thumb-fallback">
                              <Film size={24} />
                            </div>
                          )}
                          <span className="video-play-badge">
                            <Play size={16} fill="#fff" />
                          </span>
                          {v.durationMs > 0 && (
                            <span className="video-duration-pill">{formatVideoDuration(v.durationMs)}</span>
                          )}
                          <span className="photo-caption">{v.name}</span>
                        </div>
                      );
                    })}
                  </div>
                  {videosHasMore && (
                    <div
                      ref={videosSentinelRef}
                      style={{
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        gap: 8,
                        marginTop: 18,
                        padding: '10px 0',
                        fontSize: 12.5,
                        color: 'var(--text-muted)',
                      }}
                    >
                      <RefreshCw size={13} />
                      <span>
                        {videosLoading
                          ? 'Loading more videos...'
                          : `Scroll for more (${videosTotal - videos.length} remaining)`}
                      </span>
                    </div>
                  )}
                </>
              )
            ) : (
              <div className="card stack-sm">
                <div className="row-sm" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {[
                    { id: 'storage', label: 'All Storage', path: '' },
                    { id: 'downloads', label: 'Downloads', path: 'Download' },
                    { id: 'documents', label: 'Documents', path: 'Documents' },
                    { id: 'videos', label: 'Videos', path: '' },
                    { id: 'audio', label: 'Audio', path: '' },
                  ].map((c) => {
                    const isCatActive =
                      c.id === 'documents'
                        ? filesCategory === 'storage' && filesPath.startsWith('Documents')
                        : c.id === 'downloads'
                          ? filesCategory === 'downloads' || (filesCategory === 'storage' && filesPath.startsWith('Download'))
                          : filesCategory === c.id && !(c.id === 'storage' && (filesPath.startsWith('Documents') || filesPath.startsWith('Download')));
                    return (
                      <button
                        key={c.id}
                        className={`btn btn-sm ${isCatActive ? 'btn-primary' : ''}`}
                        onClick={() => {
                          if (c.id === 'documents') handleLoadFiles('storage', 'Documents');
                          else if (c.id === 'downloads') handleLoadFiles(filesAllGranted ? 'storage' : 'downloads', filesAllGranted ? 'Download' : '');
                          else handleLoadFiles(c.id, '');
                        }}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>

                {filesCategory === 'storage' && (
                  <div className="row-sm" style={{ gap: 8, padding: '6px 10px', borderRadius: 10, background: 'rgba(246, 239, 233, 0.7)' }}>
                    <button
                      className="btn btn-sm"
                      disabled={!filesPath || !connected}
                      onClick={() => handleLoadFiles('storage', filesParentPath)}
                    >
                      <ArrowLeft size={13} /> Up
                    </button>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                      /Phone/{filesPath}
                    </span>
                  </div>
                )}

                {!filesAllGranted && (filesCategory === 'storage' || filesCategory === 'downloads') && (
                  <div className="note-box">
                    To browse <strong>all folders, PDFs, ZIPs, APKs &amp; WhatsApp files</strong> directly from your Mac, open <strong>DroidLink</strong> on your phone → <strong>Setup</strong> → tap <strong>Allow All Files Access</strong>.
                    Meanwhile, <strong>Videos</strong>, <strong>Audio</strong>, and files you send from your phone already work right away!
                  </div>
                )}

                {filesPermNeeded && (
                  <div className="note-box">
                    Tap <strong>SMS, Call &amp; Camera</strong> in <strong>DroidLink</strong> on your phone to allow reading {filesCategory}.
                  </div>
                )}

                {filesError && <div style={{ color: '#b91c1c', fontSize: 12.5 }}>{filesError}</div>}

                {filesLoading ? (
                  <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                    Loading files from phone...
                  </div>
                ) : filesEntries.length === 0 ? (
                  <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                    {connected ? 'No files in this folder yet.' : 'Connect your phone to browse files.'}
                  </div>
                ) : (
                  <div className="file-list">
                    {filesEntries.map((en) => {
                      const key = en.id || en.path || en.name;
                      const isSel = selectedFileKeys.includes(key);
                      const mime = en.mimeType || '';
                      const Icon = en.isDir
                        ? Folder
                        : mime.startsWith('video/')
                          ? Film
                          : mime.startsWith('audio/')
                            ? Music
                            : mime.startsWith('image/')
                              ? ImageIcon
                              : mime.includes('pdf') || mime.startsWith('text/')
                                ? FileText
                                : FileIcon;
                      return (
                        <div
                          key={key}
                          className={`file-row ${isSel ? 'selected' : ''}`}
                          onClick={() => (en.isDir ? handleOpenFolderEntry(en) : toggleFileSelected(key))}
                        >
                          <div className="row-sm" style={{ minWidth: 0, flex: 1 }}>
                            {!en.isDir ? (
                              <button
                                type="button"
                                className={`file-check ${isSel ? 'checked' : ''}`}
                                onClick={(e) => toggleFileSelected(key, e)}
                              >
                                {isSel && <Check size={11} strokeWidth={3} />}
                              </button>
                            ) : (
                              <span style={{ width: 20, flexShrink: 0 }} />
                            )}
                            <span className={`file-icon-box ${en.isDir ? 'dir' : ''}`}>
                              <Icon size={15} />
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div className="dash-preview" style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>
                                {en.name}
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                {en.isDir
                                  ? `${en.itemCount || 0} item(s)`
                                  : `${formatBytes(en.size)}${en.modified ? ` · ${new Date(en.modified).toLocaleDateString()}` : ''}`}
                              </div>
                            </div>
                          </div>
                          {en.isDir ? (
                            <button
                              className="btn btn-sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenFolderEntry(en);
                              }}
                            >
                              Open
                            </button>
                          ) : (
                            <div className="row-sm" style={{ gap: 6, flexShrink: 0 }}>
                              {isVideoEntry(en) && (
                                <button
                                  className="btn btn-sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenVideo(en);
                                  }}
                                >
                                  <Play size={12} /> Play
                                </button>
                              )}
                              <button
                                className="btn btn-sm btn-primary"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePullSingleFile(en);
                                }}
                              >
                                <Download size={12} /> Download
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'notifications' && (
          <div className="content scrollable">
            {mediaState.active && (
              <MusicPlayerCard
                media={mediaState}
                deviceName={deviceStatus.deviceName}
                onControl={handleMediaControl}
                onCopyInfo={(text) => text && handleCopy(text)}
                onSync={() => api?.sendCommand('request_sync', {})}
                style={{ marginBottom: 16 }}
              />
            )}

            {notifications.length === 0 ? (
              <div className="empty-state">
                <Bell size={28} />
                <h3>No Notifications</h3>
                <p style={{ fontSize: 13 }}>Incoming WhatsApp, Gmail OTPs, and app alerts will show up here live.</p>
              </div>
            ) : (
              <div className="notif-list">
                {notifications.map((n) => {
                  const full = n.fullText || n.text || '';
                  const canExpand = Boolean(
                    n.expandable || full.length > (n.text || '').length + 10 || full.includes('\n') || full.length > 95
                  );
                  const isOpen = Boolean(expandedNotifs[n.key]);
                  return (
                    <div key={n.key} className="notif-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="notif-app">
                            {n.appName || n.packageName}
                            {n.subText ? ` · ${n.subText}` : ''} · {formatTime(n.time)}
                          </div>
                          <div className="notif-title">{n.title}</div>
                          <div className={isOpen ? 'notif-full-text' : 'notif-text-clamped'}>
                            {isOpen ? full : (n.text || full)}
                          </div>
                          {n.otpCode && (
                            <button
                              className="otp-chip"
                              style={{ marginTop: 8 }}
                              onClick={() => handleCopy(n.otpCode)}
                            >
                              {copiedOtp === n.otpCode ? <Check size={12} /> : <Copy size={12} />}
                              OTP {n.otpCode}
                            </button>
                          )}
                        </div>
                        <div className="row-sm" style={{ gap: 6, flexShrink: 0 }}>
                          {canExpand && (
                            <button
                              className="btn btn-sm"
                              title={isOpen ? 'Collapse' : 'Show full message / email'}
                              onClick={() => toggleExpandNotif(n.key)}
                            >
                              {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                          )}
                          <button className="btn btn-sm" title="Dismiss" onClick={() => handleDismissNotif(n.key)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      {n.canReply && (
                        <form className="row-sm" onSubmit={(e) => handleReplyNotif(e, n)}>
                          <input
                            className="input"
                            placeholder={n.replyLabel ? `${n.replyLabel} via ${n.appName || 'app'}...` : 'Quick reply...'}
                            value={replyDrafts[n.key] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [n.key]: e.target.value }))
                            }
                          />
                          <button
                            className="btn btn-primary btn-sm"
                            type="submit"
                            disabled={!(replyDrafts[n.key] || '').trim()}
                          >
                            <Send size={12} /> Reply
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'contacts' && (
          <div className="content scrollable">
            <div className="card" style={{ marginBottom: 14 }}>
              <div className="device-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: 15 }}>Contacts ({contacts.length})</h3>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Search your phonebook to call or message anyone directly.
                  </div>
                </div>
                <div className="row-sm" style={{ flexWrap: 'wrap' }}>
                  <input
                    className="input"
                    style={{ width: 240, padding: '7px 12px', fontSize: 13 }}
                    placeholder="Search name or number..."
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                  />
                  <button
                    className="btn btn-sm"
                    disabled={!connected}
                    onClick={handleSync}
                  >
                    <RefreshCw size={13} /> Sync
                  </button>
                </div>
              </div>
            </div>

            {filteredContacts.length === 0 ? (
              <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
                <Users size={32} />
                <h3>{contacts.length === 0 ? 'No Contacts Synced Yet' : 'No Matching Contacts'}</h3>
                <p style={{ fontSize: 13 }}>
                  {contacts.length === 0
                    ? 'Allow Contacts permission on your phone and click Sync.'
                    : 'Try a different name or phone number.'}
                </p>
              </div>
            ) : (
              <div className="contacts-grid">
                {filteredContacts.slice(0, 200).map((c) => {
                  const initial = (c.name || '#').trim().charAt(0).toUpperCase();
                  return (
                    <div
                      key={`${c.name}-${c.number}`}
                      className="contact-card"
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedContact(c)}
                    >
                      <div className="row-sm" style={{ minWidth: 0, flex: 1 }}>
                        <span className="contact-avatar">{initial}</span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="contact-name-full">
                            {c.name}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                            {c.number}
                          </div>
                        </div>
                      </div>
                      <div className="row-sm" style={{ gap: 6, flexShrink: 0 }}>
                        <button
                          className="contact-icon-btn"
                          title={`Message ${c.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openContactThread(c.name, c.number);
                            setTab('messages');
                          }}
                        >
                          <MessageSquare size={15} />
                        </button>
                        <button
                          className="contact-icon-btn primary"
                          title={`Call ${c.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePlaceCall(c.number, c.name);
                          }}
                        >
                          <Phone size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {filteredContacts.length > 200 && (
              <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', marginTop: 14 }}>
                Showing first 200 of {filteredContacts.length} contacts — type in Search to filter.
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
                  placeholder="Enter number or search contact"
                  value={dialNumber}
                  onChange={(e) => setDialNumber(e.target.value)}
                />
                {callSearchMatches.length > 0 && (
                  <div className="stack-sm" style={{ marginBottom: 10 }}>
                    {callSearchMatches.map((c) => (
                      <div
                        key={`dial-${c.name}-${c.number}`}
                        className="dash-item device-row"
                        style={{ padding: '7px 10px' }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="dash-preview" style={{ fontWeight: 600, fontSize: 12.5 }}>{c.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.number}</div>
                        </div>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => handlePlaceCall(c.number, c.name)}
                        >
                          <Phone size={11} /> Call
                        </button>
                      </div>
                    ))}
                  </div>
                )}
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
                            <div style={{ fontSize: 13, fontWeight: 600 }}>{lookupContactLabel(c.number, c.contactName)}</div>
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
          <div className="content scrollable">
            <div className="row-sm" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
              <button
                className={`btn btn-sm ${screenMode === 'native' ? 'btn-primary' : ''}`}
                onClick={() => setScreenMode('native')}
              >
                Standard
              </button>
              <button
                className={`btn btn-sm ${screenMode === 'scrcpy' ? 'btn-primary' : ''}`}
                onClick={() => setScreenMode('scrcpy')}
              >
                Screen-Off Mode
              </button>
            </div>

            {screenMode === 'native' ? (
              <div className="mirror-layout">
                <div className="card mirror-viewer-card">
                  <div className="device-row" style={{ width: '100%' }}>
                    <div className="row-sm">
                      <h3 style={{ fontSize: 15 }}>Phone Screen</h3>
                      <span className={mirrorActive ? 'pill-ok' : 'pill-muted'}>
                        {mirrorActive
                          ? `LIVE${mirrorMeta.fps ? ` · ${mirrorMeta.fps} FPS` : ''}`
                          : 'Idle'}
                      </span>
                    </div>
                    <span className={mirrorTouchEnabled ? 'pill-ok' : 'pill-warn'}>
                      {mirrorTouchEnabled ? 'Touch ON' : 'View Only'}
                    </span>
                  </div>

                  {mirrorTouchEnabled && connected && (
                    <button
                      className="btn btn-sm"
                      style={{ width: '100%' }}
                      onClick={() => api?.sendCommand('disable_touch_control', {})}
                      title="Instantly turns OFF Accessibility on your phone so banking & UPI apps open normally"
                    >
                      Pause Touch Control (For Banking / UPI Apps)
                    </button>
                  )}

                  <H264ScreenCanvas
                    api={api}
                    active={mirrorActive}
                    touchEnabled={mirrorTouchEnabled}
                    audioEnabled={mirrorAudioEnabled}
                    onMeta={handleMirrorMeta}
                    onActiveChange={handleMirrorActiveChange}
                    onInput={sendScreenInput}
                    onRequestKeyframe={handleRequestKeyframe}
                    onNotify={notify}
                  />

                  <div className="row-sm" style={{ width: '100%' }}>
                    <button
                      className={`btn btn-sm ${mirrorAudioEnabled ? 'btn-primary' : ''}`}
                      style={{ flex: 1 }}
                      onClick={handleToggleMirrorAudio}
                    >
                      {mirrorAudioEnabled ? <Volume2 size={13} /> : <Volume1 size={13} />}
                      {mirrorAudioEnabled ? 'App Audio: ON' : 'App Audio: Muted'}
                      {mirrorActive && !mirrorAudioAvailable ? ' (grant Mic perm)' : ''}
                    </button>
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
                        <MonitorSmartphone size={14} /> Start Screen Share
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
                    <h3 style={{ fontSize: 15 }}>Quick Controls</h3>
                    <p style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                      Works even while your phone is locked or on the charger.
                    </p>
                    <div className="row-sm">
                      <button
                        className={`btn ${phoneRinging ? 'btn-danger' : 'btn-primary'}`}
                        style={{ flex: 1 }}
                        onClick={handleToggleFindPhone}
                        disabled={!connected}
                      >
                        <Bell size={14} />
                        {phoneRinging ? 'Stop Ringing' : 'Find My Phone (Ring Loud)'}
                      </button>
                    </div>
                    <form className="row-sm" onSubmit={handleSendClipboardToPhone}>
                      <input
                        className="input"
                        placeholder="Text to send to phone clipboard (or leave blank to send Mac's clipboard)"
                        value={clipText}
                        onChange={(e) => setClipText(e.target.value)}
                      />
                      <button className="btn btn-sm" type="submit" disabled={!connected}>
                        <Copy size={12} /> Push
                      </button>
                    </form>
                  </div>

                  <div className="card stack-sm">
                    <h3 style={{ fontSize: 15 }}>Live Screen Control</h3>
                    <p style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      Smooth mirror of your phone screen with touch, two-finger scroll, and live audio.
                    </p>
                    <div className="kv-row">
                      <span>Quality</span>
                      <span className="mono">HD · 30 FPS</span>
                    </div>
                    <div className="kv-row">
                      <span>Resolution</span>
                      <span className="mono">
                        {mirrorMeta.width && mirrorMeta.height ? `${mirrorMeta.width}×${mirrorMeta.height}` : 'Auto'}
                      </span>
                    </div>
                    <div className="kv-row">
                      <span>Internet Needed</span>
                      <span className="pill-ok">No (Same Wi-Fi)</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="screen-grid">
                <div className="card stack-sm">
                  <h3 style={{ fontSize: 15 }}>Pro Screen-Off Mode (scrcpy -S)</h3>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    Powers OFF your phone&apos;s physical OLED panel while giving you 60 FPS control, keyboard typing, and passcode unlock from your Mac.
                  </p>
                  <div className="kv-row">
                    <span>adb</span>
                    <span className={tools.adb ? 'pill-ok' : 'pill-warn'}>
                      {tools.adb ? 'Installed' : 'Missing'}
                    </span>
                  </div>
                  <div className="kv-row">
                    <span>scrcpy</span>
                    <span className={tools.scrcpy ? 'pill-ok' : 'pill-warn'}>
                      {tools.scrcpy ? 'Installed' : 'Not installed'}
                    </span>
                  </div>
                  {!tools.scrcpy && (
                    <div className="code-line">brew install scrcpy</div>
                  )}
                  <label className="row-sm" style={{ fontSize: 13, cursor: 'pointer', marginTop: 4 }}>
                    <input
                      type="checkbox"
                      checked={turnScreenOff}
                      onChange={(e) => setTurnScreenOff(e.target.checked)}
                    />
                    <span>Turn phone screen OFF while mirroring (<code>-S</code>)</span>
                  </label>
                  <div className="row-sm" style={{ marginTop: 6 }}>
                    <button className="btn btn-primary" style={{ flex: 1 }} onClick={handleLaunchScrcpy}>
                      <MonitorSmartphone size={14} />
                      {scrcpyRunning ? 'scrcpy Running' : 'Launch Phone Screen'}
                    </button>
                    {scrcpyRunning && (
                      <button className="btn btn-danger" onClick={handleStopScrcpy}>
                        Stop
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    Shortcuts: <strong>Left Cmd + O</strong> (screen off) · <strong>Left Cmd + Shift + O</strong> (screen on)
                  </div>
                </div>

                <div className="card stack-sm">
                  <div className="device-row">
                    <h3 style={{ fontSize: 15 }}>Wireless Debugging</h3>
                    <button className="btn btn-sm" onClick={handleAdbDiscover}>
                      <RefreshCw size={12} /> Auto-Find Phone
                    </button>
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    On Android: <strong>Developer Options → Wireless Debugging</strong>. Click <strong>Auto-Find</strong> to fill the IP &amp; port automatically.
                  </p>
                  <form className="row-sm" onSubmit={handleAdbConnect}>
                    <input
                      className="input"
                      placeholder="Connect IP:PORT (e.g. 192.168.1.3:44855)"
                      value={adbEndpoint}
                      onChange={(e) => setAdbEndpoint(e.target.value)}
                    />
                    <button className="btn" type="submit">Connect</button>
                  </form>
                  {adbStatus && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{adbStatus}</div>
                  )}

                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }} className="stack-sm">
                    <div style={{ fontSize: 12, fontWeight: 600 }}>First-Time Pairing (6-digit code)</div>
                    <form className="stack-sm" onSubmit={handleAdbPair}>
                      <input
                        className="input"
                        style={{ width: '100%', minWidth: 0 }}
                        placeholder="Pairing IP:PORT"
                        value={adbPairEndpoint}
                        onChange={(e) => setAdbPairEndpoint(e.target.value)}
                      />
                      <div className="row-sm" style={{ width: '100%' }}>
                        <input
                          className="input"
                          style={{ flex: 1, minWidth: 0 }}
                          placeholder="6-digit code"
                          value={adbPairCode}
                          onChange={(e) => setAdbPairCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        />
                        <button className="btn btn-primary" style={{ flexShrink: 0 }} type="submit">Pair</button>
                      </div>
                    </form>
                    {adbPairStatus && (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{adbPairStatus}</div>
                    )}
                  </div>

                  {adbDevices.filter((d) => d.state === 'device').length > 0 && (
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
                </div>
              </div>
            )}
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
                <div className="kv-row" style={{ gap: 10 }}>
                  <span>Desktop Name</span>
                  <form className="row-sm" style={{ flex: 1, maxWidth: 280 }} onSubmit={handleSaveDesktopName}>
                    <input
                      className="input"
                      style={{ padding: '5px 10px', fontSize: 12.5 }}
                      placeholder="e.g. Ganesh's Mac"
                      value={desktopNameDraft}
                      onChange={(e) => setDesktopNameDraft(e.target.value)}
                    />
                    <button className="btn btn-sm btn-primary" type="submit">
                      Save
                    </button>
                  </form>
                </div>
                {connected && activeDeviceId && (
                  <div className="kv-row" style={{ gap: 10 }}>
                    <span>Active Phone Name</span>
                    <form className="row-sm" style={{ flex: 1, maxWidth: 280 }} onSubmit={handleSavePhoneName}>
                      <input
                        className="input"
                        style={{ padding: '5px 10px', fontSize: 12.5 }}
                        placeholder="e.g. Mom's Phone"
                        value={phoneNameDraft}
                        onChange={(e) => setPhoneNameDraft(e.target.value)}
                      />
                      <button className="btn btn-sm" type="submit">
                        Rename
                      </button>
                    </form>
                  </div>
                )}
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
                    {connected
                      ? `${devices.length} connected (Active: ${clientInfo?.deviceName})`
                      : 'Waiting for phone'}
                  </span>
                </div>
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }} className="stack-sm">
                  <div className="device-row">
                    <span style={{ fontSize: 12.5, fontWeight: 700 }}>Remote Connection</span>
                    <span className={relayStatus.connected ? 'pill-ok' : 'pill-muted'}>
                      {relayStatus.status === 'Connected (E2EE)' ? 'Connected' : (relayStatus.status || 'Off')}
                    </span>
                  </div>
                  <form className="row-sm" onSubmit={handleSaveRelayUrl}>
                    <input
                      className="input"
                      placeholder="Paste remote link URL (optional)"
                      value={relayUrlDraft}
                      onChange={(e) => setRelayUrlDraft(e.target.value)}
                    />
                    <button className="btn btn-sm btn-primary" type="submit">
                      Save
                    </button>
                  </form>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                    Optional link to stay connected on mobile data or any Wi-Fi. Same Wi-Fi always connects directly.
                  </div>
                </div>
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }} className="stack-sm">
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>Away Mode (Access Mac from Phone)</div>
                  <label className="row-sm" style={{ fontSize: 12.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={allowRemoteFiles}
                      onChange={async (e) => {
                        const next = e.target.checked;
                        setAllowRemoteFiles(next);
                        await api?.setAllowMacFiles?.(next);
                        notify(next ? 'Phones can browse Mac home folders' : 'Remote Mac file browsing turned OFF');
                      }}
                    />
                    <span>Allow phone to browse Desktop, Documents &amp; Downloads</span>
                  </label>
                  <label className="row-sm" style={{ fontSize: 12.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={keepAwake}
                      onChange={async (e) => {
                        const next = e.target.checked;
                        setKeepAwake(next);
                        await api?.setKeepAwake?.(next);
                        notify(next ? 'Mac will stay awake while you are away' : 'Normal Mac sleep restored');
                      }}
                    />
                    <span>Keep Mac awake while DroidLink is open</span>
                  </label>
                  <button
                    className="btn btn-sm"
                    onClick={() => api?.openPrivacySettings?.()}
                    title="Enable Desktop / Documents access for Terminal or DroidLink"
                  >
                    Open macOS Folder Permissions
                  </button>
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

      {selectedContact && (() => {
        const digits = (selectedContact.number || '').replace(/\D/g, '');
        const matchKey = digits.length > 10 ? digits.slice(-10) : digits;
        const smsCount = messages.filter((m) => {
          const md = (m.address || '').replace(/\D/g, '');
          return matchKey && md.endsWith(matchKey);
        }).length;
        const callCount = calls.filter((c) => {
          const cd = (c.number || '').replace(/\D/g, '');
          return matchKey && cd.endsWith(matchKey);
        }).length;
        const initial = (selectedContact.name || '#').trim().charAt(0).toUpperCase();
        return (
          <div className="modal-backdrop" onClick={() => setSelectedContact(null)}>
            <div className="modal-card" style={{ width: 'min(400px, 92vw)' }} onClick={(e) => e.stopPropagation()}>
              <div className="device-row" style={{ alignItems: 'flex-start', gap: 12 }}>
                <div className="row-sm" style={{ gap: 12, alignItems: 'center' }}>
                  <span className="contact-avatar" style={{ width: 48, height: 48, fontSize: 19 }}>
                    {initial}
                  </span>
                  <div>
                    <h3 style={{ fontSize: 16, lineHeight: 1.3 }}>{selectedContact.name}</h3>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {callCount} call{callCount === 1 ? '' : 's'} · {smsCount} message{smsCount === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => setSelectedContact(null)} title="Close">
                  <X size={14} />
                </button>
              </div>

              <div className="kv-row" style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(246, 239, 233, 0.72)' }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Phone Number</div>
                  <div className="mono" style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>
                    {selectedContact.number}
                  </div>
                </div>
                <button
                  className="btn btn-sm"
                  onClick={() => handleCopy(selectedContact.number)}
                  title="Copy phone number"
                >
                  {copiedOtp === selectedContact.number ? <Check size={13} /> : <Copy size={13} />}
                  {copiedOtp === selectedContact.number ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="row-sm">
                <button
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const c = selectedContact;
                    setSelectedContact(null);
                    handlePlaceCall(c.number, c.name);
                  }}
                >
                  <Phone size={14} /> Call
                </button>
                <button
                  className="btn"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const c = selectedContact;
                    setSelectedContact(null);
                    openContactThread(c.name, c.number);
                    setTab('messages');
                  }}
                >
                  <MessageSquare size={14} /> Message
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
