// Starting product list, taken from your Excel file "army stadium quatation.xlsx".
// Names are kept exactly as written. No prices and no specifications were invented,
// so every item is "Needs Review" until you add its model, specs and price.

export const SEED_PRODUCTS = [
  { no: 1, name: 'cameara', qty: 36, unit: 'Nos', group: 'Camera' },
  { no: 2, name: 'PTZ = 1', qty: 1, unit: 'Nos', group: 'Camera' },
  { no: 3, name: 'NUR = 84 channel', qty: 1, unit: 'Nos', group: 'Recorder' },
  { no: 4, name: 'Hard Disk 4TB', qty: 4, unit: 'Nos', group: 'Storage' },
  { no: 5, name: 'U Rack 42U', qty: 1, unit: 'Nos', group: 'Rack' },
  { no: 6, name: 'LED', qty: 1, unit: 'Nos', group: 'Monitor' },
  { no: 7, name: '24 port odf Loaded = 01', qty: 1, unit: 'Nos', group: 'Fiber' },
  { no: 8, name: 'HDMI cable 02 10M', qty: 1, unit: 'Nos', group: 'Accessories' },
  { no: 9, name: 'Wireless mouse of', qty: 1, unit: 'Nos', group: 'Accessories' },
  { no: 10, name: 'Ups 01', qty: 1, unit: 'Nos', group: 'UPS' },
  { no: 11, name: 'Battery 01', qty: 1, unit: 'Nos', group: 'UPS' },
  { no: 12, name: 'DP BOX U Rake out door', qty: 6, unit: 'Nos', group: 'Rack' },
  { no: 13, name: '16 port poe Switch SFP/ Giga', qty: 1, unit: 'Nos', group: 'Network' },
  { no: 14, name: '8 port poe Switch & SFP/Giga', qty: 2, unit: 'Nos', group: 'Network' },
  { no: 15, name: '4 port poe Switch+ SFP', qty: 4, unit: 'Nos', group: 'Network' },
  { no: 16, name: 'SFP Moclule', qty: 14, unit: 'Nos', group: 'Fiber' },
  { no: 17, name: 'Switch Giga for Control room 16 port', qty: 1, unit: 'Nos', group: 'Network' },
  { no: 18, name: 'power Connector', qty: 6, unit: 'Steps', group: 'Accessories' },
  { no: 19, name: 'pitch cord', qty: 20, unit: 'Pcs', group: 'Accessories' },
  { no: 20, name: 'ODF 4 port Looed', qty: 6, unit: 'Nos', group: 'Fiber' },
  { no: 21, name: 'Fiber cable', qty: 2000, unit: 'M', group: 'Cable' },
  { no: 22, name: 'power cable', qty: 2000, unit: 'M', group: 'Cable' },
  { no: 23, name: 'Cat 6 Cable', qty: 4, unit: 'Roll', group: 'Cable' },
  { no: 24, name: 'PVC pipe', qty: 2000, unit: 'M', group: 'Installation' },
  { no: 25, name: 'P72 poul 8ft Height', qty: 1, unit: 'Nos', group: 'Installation' },
  { no: 26, name: 'PVC camera Box 4x4', qty: 36, unit: 'Nos', group: 'Installation' },
  { no: 27, name: 'Pvc Camera Boon 6x8', qty: 1, unit: 'Nos', group: 'Installation' },
  { no: 28, name: 'RJ45 connector', qty: 2, unit: 'Nos', group: 'Accessories' },
  { no: 29, name: 'Sfp Switch 8 port', qty: 1, unit: 'Nos', group: 'Network' },
  { no: 30, name: 'Splicing points', qty: 80, unit: 'Nos', group: 'Fiber' },
  { no: 31, name: 'PDU', qty: 2, unit: 'Nos', group: 'Accessories' },
  { no: 32, name: 'Digging', qty: 1300, unit: 'M', group: 'Installation' },
  { no: 33, name: 'Jointer fiber 12 core', qty: 1, unit: 'Nos', group: 'Fiber' },
];

// Not products: kept separately so they can be added to quotations as "Other" lines.
export const SEED_OTHER_LINES = [
  'One job tap etc',
  'lips 600 pipe.',
  'flexnable pipe + pitch + Rowal plug + climp + Sagat Band+ Tape + Tie cable.',
];

export const SEED_INSTALLATION = [
  'installation charges',
  'cameara installation',
  'Fiber cable installation',
  'Cat 6 Cable installation',
  'power cable installation',
];
