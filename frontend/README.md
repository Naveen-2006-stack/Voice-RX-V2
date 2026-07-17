# Voice RX V2 - Frontend

Next.js 15 medical cockpit for real-time voice-to-prescription workflow.

## Tech Stack

- **Framework**: Next.js 15 (App Router, React 18, TypeScript)
- **Styling**: Tailwind CSS, CSS Variables for theming
- **Components**: Radix UI primitives + custom medical components
- **Animation**: Framer Motion (physics-based, spring animations)
- **State**: Zustand with persistence + React Context for theme
- **Icons**: Lucide React
- **Notifications**: Sonner

## Quick Start

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000

## Project Structure

```
frontend/
├── src/
│   ├── app/
│   │   ├── layout.tsx          # Root layout with providers
│   │   ├── page.tsx            # Main dashboard page
│   │   └── globals.css         # Global styles + CSS variables
│   ├── components/
│   │   ├── Providers.tsx       # Theme + Toast providers
│   │   ├── VoiceHUD.tsx        # Audio recording + visualization
│   │   ├── PrescriptionCanvas.tsx  # Interactive prescription editor
│   │   ├── PatientQueue.tsx    # Left sidebar patient list
│   │   └── FHIRInspector.tsx   # Right sidebar FHIR inspector
│   ├── lib/
│   │   ├── store.ts            # Zustand state management
│   │   └── utils.ts            # Utility functions
│   └── _types.ts               # TypeScript type definitions
├── package.json
├── tsconfig.json
├── tailwind.config.ts
├── next.config.js
└── postcss.config.js
```

## Key Components

### VoiceHUD
- Real-time audio waveform visualization (Canvas-based)
- Morphing states: Idle → Recording → Processing → Syncing → Error
- Speech detection with visual feedback
- Recognized command badges (structural anchors)

### PrescriptionCanvas
- Expandable medication cards with inline editing
- Smart fields with confidence indicators
- Auto-expanding shorthand (BID → "Twice daily")
- Sign & Send with satisfying animation

### PatientQueue
- Real-time status tracking
- Search + filter
- Keyboard navigation
- Drag-ready architecture

### FHIRInspector
- Collapsible resource sections
- Live FHIR JSON preview
- Confidence scoring per resource
- Bundle export

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Space` | Toggle recording |
| `Cmd+K` | Search patients |
| `Cmd+Enter` | Sign & Send |
| `Cmd+B` | Toggle sidebar |
| `Cmd+Shift+T` | Toggle theme |

## Theming

CSS variables in `globals.css`:
- `--background`, `--foreground`
- `--primary`, `--primary-foreground`
- `--card`, `--card-foreground`
- `--radius`
- Medical accent colors: `--medical-emerald`, `--medical-amber`, `--medical-rose`

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `NEXT_PUBLIC_API_URL` | Backend API URL | `http://localhost:8000` |
| `NEXT_PUBLIC_ENABLE_MOCK_DATA` | Use mock data | `true` |

## Backend Integration

The frontend connects to the FastAPI backend at `/api/v2/process-dictation`:

```typescript
// Expected response shape
interface DictationResponse {
  success: boolean;
  extraction: ClinicalExtraction;
  fhirBundle?: FHIRBundle;
  medications: MedicationRequest[];
  observations: Observation[];
  warnings: string[];
  processingTimeMs: number;
  llmConfidence: number;
}
```

## Development

```bash
npm run dev       # Start dev server with Turbopack
npm run build     # Production build
npm run start     # Start production server
npm run lint      # ESLint
npm run type-check # TypeScript check
```

## Accessibility

- WCAG 2.1 AA compliant
- Full keyboard navigation
- ARIA labels on all interactive elements
- Focus visible states
- Reduced motion support
- High contrast mode compatible

## Performance

- Framer Motion layout animations (GPU accelerated)
- Zustand selectors for minimal re-renders
- Canvas-based waveform (60fps)
- Code splitting via Next.js App Router
- Turbopack for fast HMR