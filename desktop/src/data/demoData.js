export const DEMO_MESSAGES = [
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

export const DEMO_NOTIFS = [
  {
    key: 'n-gmail',
    appName: 'Gmail',
    packageName: 'com.google.android.gm',
    title: 'Your Google Verification Code',
    subText: 'ganesh@example.com',
    text: 'Use 739104 to verify your sign-in from a new device...',
    fullText:
      "Hi Ganesh,\n\nWe noticed a sign-in attempt on your account.\nYour one-time verification code is: 739104\n\nThis code expires in 10 minutes. If this wasn't you, please review your security activity right away.",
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

export const DEMO_SIMS = [
  { slotIndex: 0, subscriptionId: 1, displayName: 'SIM 1', carrierName: 'Jio 5G', number: '+91 98765 00001' },
  { slotIndex: 1, subscriptionId: 2, displayName: 'SIM 2', carrierName: 'Airtel', number: '+91 98765 00002' },
];

export const DEMO_CALLS = [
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
