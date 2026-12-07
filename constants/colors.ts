/**
 * VertiFarm Color System
 * Moss redesign: stone canvas, white cards, forest ink, lime accent (UI INSPO)
 */

export const colors = {
  // Brand / Botanical Primary
  primary: '#1B3B2B', // Deep forest green - main brand & primary actions
  primaryLight: '#2B5040',
  primaryDark: '#12281D',
  primaryMuted: '#E7EDE4',
  leafGreen: '#34A853', // Bright vibrant leaf icon accent
  leafGreenLight: '#E6F4EA',

  // Lime / moss accent (MOSS + Agrotech references): CTAs, chips, active states
  lime: '#D3E97A', // Capture button, primary CTA fill, match pill
  limeDeep: '#B5CF52', // Pressed / border / progress on light surfaces
  limeSoft: '#EEF5D2', // Tinted chip / selected row background
  moss: '#88A33B', // Moss green for secondary data accents
  onLime: '#1B3B2B', // Text and icons drawn on lime
  // Dark imagery surfaces (camera, hero overlays)
  ink: '#0F1A14',
  scrim: 'rgba(15, 26, 20, 0.55)',
  scrimLight: 'rgba(15, 26, 20, 0.28)',
  glass: 'rgba(255, 255, 255, 0.16)',
  glassBorder: 'rgba(255, 255, 255, 0.28)',

  // Backgrounds & Surfaces
  background: '#F3F2ED', // Warm stone app background
  backgroundSecondary: '#ECEBE4',
  surface: '#FFFFFF', // Pure white card surfaces
  surfaceSubtle: '#F7F6F1', // Inset rows inside white cards
  surfaceElevated: '#FFFFFF',

  // Typography / Content
  textPrimary: '#17261D', // Deep charcoal / near-black botanical
  textSecondary: '#56635A', // Muted gray-green secondary
  textMuted: '#66705F', // Placeholder / caption (4.6:1 on background, WCAG AA)
  textInverse: '#FFFFFF', // White text on dark green surfaces

  // Status System (Never rely on color alone)
  status: {
    healthy: {
      primary: '#2E7D32',
      background: '#E8F5E9',
      border: '#C8E6C9',
      text: '#1B5E20',
      label: 'Normal',
    },
    warning: {
      primary: '#D97706',
      background: '#FEF3C7',
      border: '#FDE68A',
      text: '#92400E',
      label: 'Warning',
    },
    critical: {
      primary: '#DC2626',
      background: '#FEE2E2',
      border: '#FECACA',
      text: '#991B1B',
      label: 'Attention',
    },
    offline: {
      primary: '#6B7280',
      background: '#F3F4F6',
      border: '#E5E7EB',
      text: '#374151',
      label: 'Offline',
    },
    info: {
      primary: '#0284C7',
      background: '#E0F2FE',
      border: '#BAE6FD',
      text: '#0369A1',
      label: 'Info',
    },
  },

  // Metric Specific Accent Colors (Matching Reference Chart Lines)
  metrics: {
    temperature: '#E53E3E', // Thermometer Red
    humidity: '#3182CE', // Droplet Blue
    soilMoisture: '#38A169', // Soil/Plant Green
    ph: '#805AD5', // Beaker Purple
    tds: '#0D9488', // Mineral Teal
    light: '#D97706', // Sun Amber/Yellow
  },

  // Soft tinted icon backgrounds paired with each metric accent
  metricsSurface: {
    temperature: '#FEE2E2',
    humidity: '#E0F2FE',
    soilMoisture: '#E3F1E1',
    ph: '#F3E8FF',
    tds: '#CCFBF1',
    light: '#FEF3C7',
  },

  // Borders & Dividers
  border: '#E4E2DA',
  borderLight: '#EEECE6',
  borderDark: '#D3D0C5',
  divider: '#ECEAE3',

  // Bottom Navigation
  navBackground: '#1B3B2B', // Floating dark pill tab bar,
  navBorder: 'rgba(255, 255, 255, 0.08)',
  navActive: '#D3E97A',
  navInactive: 'rgba(255, 255, 255, 0.62)',

  // Shadows
  shadowColor: '#1B2A20',
};

export type Colors = typeof colors;
