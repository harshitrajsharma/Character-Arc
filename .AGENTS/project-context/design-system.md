# Character Arc design handbook

Character Arc is a personal learning workspace. Exam Prep and Assessments are native destinations. The same authorized learning services support the web and MCP. The visual language makes the app feel like one workspace through environmental material, stable reading surfaces and clear learning states.

## Protected compositions

| Surface | Preserve | Source |
| --- | --- | --- |
| Subject card | Two-line title, overall badge, chapter and topic counts, separate Weightage and Foundation, color accents, overall bar and 2×2 activity grid | `components/tools/exam-prep/subjects/subject-card.tsx` |
| Shell and navigation | Ambient context, floating breadcrumb pill, destination capsule, continuity and shared node identity | `components/navigation/navbar.tsx`, `navbar-breadcrumbs.tsx`, `breadcrumb-context.tsx` |
| Glass overlays | Real backdrop sampling in normal operation, focused content and appropriate overlay depth | `components/ui/popover.tsx`, `dialog.tsx`, `sheet.tsx` |
| Learning and analytical surfaces | Distinct activity identities, integrated metrics and dividers, question ordinals and verdicts | `components/tools/exam-prep/subjects/stats/`, `syllabus/syllabus-stage-selector.tsx`, `components/tools/mock-tests/analysis-scorecard.tsx` |
| Countdown and recommendation rail | Numerical hierarchy, clock and weeks controls, intentional inset-wide bleed, centered edge alignment and native horizontal scrolling | `components/tools/exam-prep/exam-countdown.tsx`, `subjects/exam-recommendations/` |

Sidebar, home, search, settings, question bank and builder are open to evidence-based refinement. Capture a representative browser state before changing a protected surface and compare both appearance and behavior afterward.

## Tokens, type and composition

- `app/globals.css` owns semantic pairs and Tailwind theme aliases. Read the [color context](css-color-context.md) before changing colors. Learn uses cyan, Revise uses neon blue, Practice uses amber and Test uses violet. Activity identity, progress intensity and assessment verdicts represent different information. Use labels, icons or shapes as a counterpart to color. Check computed foreground/background contrast after pairing a semantic color, including on hover.
- Inter is body UI, DM Sans is headings and Geist Mono is numerical or technical content. Use tabular numbers for changing digits. The 10 px root radius and 4 px spacing step are common foundations at default type size. Prefer fluid widths, wrapping and min-width control to preserve text reflow. See [Typography](typography.md).
- Independent entities use separate cards. Related analytical metrics share one border and outer geometry, divided internally. Floating controls use materials appropriate to their elevation. Reuse shadcn/Base UI interaction and focus semantics before adding product-specific primitives.

## Materials, motion and responsive shell

- Canvas and content surfaces stay clear for reading. Header and breadcrumb sample the underlying document, with the header adding an independent ambient gradient. Popover and dropdown pseudo-elements supply deep blur and saturation below translucent fills. Modal surfaces and backdrop scrims each keep their own recipe. The `glass-material` and `glass-scrim` classes set a solid readable fallback under system reduced transparency or unavailable backdrop filtering. The dock keeps its existing separate edge and fallback recipe. Leave Base UI portal and positioning boundaries intact.
- Motion communicates actual state. The breadcrumb preserves common ancestors and reconciles authorized route metadata. Use `MotionConfig` for Motion and preference-gated CSS for transitions. `floating-overlay-motion` removes overlay transitions under reduced motion. Keep transforms, clipping and compositing changes scoped so backdrop and scroll behavior remain valid.
- The protected breadcrumb controller lives at the authenticated shell lifetime. Registered server metadata is authoritative. Reuse navigation intents for known destinations.
- At tablet widths (48–64 rem), the sidebar reserves an icon rail. A temporary expansion opens over the page without resizing it or rewriting the desktop cookie. The dock owns narrow viewport navigation. The document reserves dock clearance for focus and scroll targets. Desktop expansion uses the existing width transition and persists by cookie.
- Exam detail places the header and subject roster in centered 72 rem frames. Recommendations occupy the inset width in normal layout. The resolved and loading tracks use the same CSS gutter calculation for first/last alignment. Keep scrolling local to the track and preserve keyboard endpoints.

## Product interaction and loading

- Learner actions retain immediate local feedback where safe. Topic writes and live assessment edits keep their existing reconciliation and permission boundaries. Scores and answers appear only after the canonical state permits them.
- Stream independent secondary data in its own boundary. On a subject, the verified syllabus and progress render while the Tests panels read assessment links. The Tests retry and confirmed states stay within those panels.
- Load optional, rich settings only when used. The assessment builder retains draft values in the parent and the optional detail form reads them when opened. Keep question indices and section associations stable across filtering and reordering.
- Workspace separates resumable attempts, submitted receipts and released results. Display the pinned title and the canonical processing state. Scheduled release and worker failure have distinct messages.

## Responsive overlays

- Use a centered `Dialog` for short tasks and `AlertDialog` for a consequential confirmation. Opt into `presentation="full-screen"` for longer forms and workspace settings when a narrow or short viewport needs the full surface. Keep side and bottom `Sheet` placement for tools whose relationship to the underlying page is meaningful.
- `OverlayViewport` follows the usable visual viewport and safe-area insets. Base UI owns the portal, focus trap and page scroll lock. Use an in-flow title, `DialogBody` or `SheetBody` for long content, and a wrapping action footer. A compact dialog can scroll as a whole when its contents exceed the panel. Keep meaningful dismiss controls reachable by touch and keyboard.
- Place nested dialogs inside their parent root. For programmatically opened children, return focus to the actual invoking control. Keep drafts in the form across orientation changes. A soft keyboard can resize or offset the visual viewport. Pinch zoom remains under browser control.

### Settings

- The authenticated shell mounts one Settings provider (`components/settings/settings-provider.tsx`) backed by an authoritative per-session browser history controller (`components/settings/settings-history.ts`). Global shortcuts (`Cmd/Ctrl+,`) open the index. Exam and subject shortcuts establish full logical ancestry via `settingsAncestry` so browser Back steps cleanly through Settings hierarchy (and closes only from root) without hijacking external routes or losing Next.js `history.state`, while Explicit Close pops back directly to the originating route and restores focus.
- Wide, tall viewports (`(min-width: 56rem) and (min-height: 34rem)`) present a split pane with a full-height sidebar (persistent `"Settings"` heading, user badge showing user name and email with workspace-name fallback only when absent/identical, categorized sections with `"Account"` active on desktop `root`) and an independent content pane (`max-w-2xl` column, top-right `X` Close button). Top-level desktop sections omit mobile Back buttons; nested learning destinations pair a compact tactile Back chip with an ancestor-only clickable breadcrumb row aligned directly above the section `<h2>`. Narrower or shorter viewports keep the full-screen compact layout with the centered title, floating Back pill, and no redundant top-right Close icon.
- Exam settings (`{ kind: "exam", examId }`) render the five configuration groups (`Core Identity`, `Goals & Timeline`, `Paper Pattern`, `Official Source`, `Agent & Privacy`) as inline toggleable `<Accordion multiple>` panels inside one unified bordered surface above the separate `Subjects` navigation row (`initialSection` auto-expands legacy section deep-links). Preserve one draft across sections of the same exam or subject, capture input changes synchronously, wire controlled `ExamDatePicker` inputs and human-readable select labels, auto-expand/focus invalid sections on error, compare against committed values, submit the entire entity draft through the existing server action, and intercept scope-leaving transitions (Sidebar, In-app Back, Browser Back/Forward, Explicit Close, Escape, Backdrop) with the `"Unsaved changes"` confirmation dialog and `popstate` cursor reconciliation. Immediate appearance preferences and credential operations use their own save lifecycles.
- On compact viewports, keep one persistent floating glass footer mounted (`Close` when clean smoothly transitioning to equal-width `Cancel` and `Save Changes` while `dirty || pending`). On desktop, mount **no action footer or reserved footer height** when clean; reveal the equal-width floating glass `Cancel` | `Save Changes` pill strictly inside the content pane only while `dirty || pending` or exiting, maintaining scroll clearance (`5.5rem`) and honoring reduced motion/transparency.
- AI Connections (`components/settings/ai-connections.tsx`) reports deployment OAuth capability, offers one-click ChatGPT/Claude URL-prefill launch, Gemini clipboard handoff, universal Copy Prompt fallbacks, and real backend-recorded authorizations + revocation (`McpOAuthConnections`). Developer settings contains API keys and workspace tool inventory. Keep one-time key disclosure out of visual evidence and logs.
- External OAuth authorization runs as a standalone Ambient Spatial UI route at `/integrations/consent` (`app/integrations/consent/page.tsx`, outside `(auth)/layout.tsx`), using CSS-first `dark:` icon/label switching in `ConsentShell`, workspace role selection, default `Read & Write access` for eligible roles, automatic `VIEWER` read-only locking, and structured recovery error states.

## Regression checks

Exercise real interactions in both themes at 1440, 1280, 1024, 768 and 390 CSS px where supported. Verify responsive reflow at enlarged text, focus return and visible focus, realistic long labels, keyboard selection, reduced motion and transparency, shell history and failure states. Keep protected comparisons rooted in actual browser captures. Individual timings are lab observations. See [E2E testing guide](e2e-testing-guide.md) and [engineering validation](../engineering/VALIDATION.md).
