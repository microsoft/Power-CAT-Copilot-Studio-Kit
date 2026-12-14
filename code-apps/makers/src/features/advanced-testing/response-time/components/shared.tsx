import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import {
  Badge,
  Body1,
  Body1Strong,
  Breadcrumb,
  BreadcrumbButton,
  BreadcrumbDivider,
  BreadcrumbItem,
  Button,
  Caption1,
  Card,
  CardHeader,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  InfoButton,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Title2,
  ToolbarButton,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
  useId,
  useRestoreFocusTarget,
} from "@fluentui/react-components";
import { ArrowLeft20Regular, Dismiss24Regular, HourglassHalf16Regular, QuestionCircleRegular, SettingsRegular } from "@fluentui/react-icons";
import { useNavigate } from "react-router-dom";
import { MeteredActionChip } from "../../../../shared/components/MeteredActionChip";
import { useKeepNavInPlace } from "../hooks/useKeepNavInPlace";
import { NARROW_QUERY, useMediaQuery } from "../hooks/useMediaQuery";
import type { BenchmarkStatus, CvBand } from "../models/types";
import { BENCHMARK_STATUS_LABEL, FEATURE_NAME } from "../models/types";
import { CV_BAND_COLOR, CV_BAND_LABEL, formatCv, isUnratedBand } from "../utils/responseTimeStats";
import { shortServiceText } from "../utils/serviceErrors";

const useStyles = makeStyles({
  section: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, outlineStyle: "none" },
  headerRow: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: tokens.spacingHorizontalS },
  headerActions: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, marginLeft: "auto" },
  backButton: { minWidth: "auto" },
  help: { maxWidth: "min(360px, calc(100vw - 32px))" },
  badge: { whiteSpace: "nowrap" },
  truncated: { display: "block", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  // ClampedText: the text cut after its lines (keeps its line breaks); the reserved row keeps boxes the same height.
  clamped: { display: "-webkit-box", WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
  unclamped: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
  moreRow: { display: "flex", minHeight: "20px", alignItems: "center" },
  moreButtonBlock: { minWidth: 0, height: "auto", padding: 0, fontWeight: tokens.fontWeightRegular, color: tokens.colorBrandForeground1 },
  moreButton: { minWidth: 0, height: "auto", paddingLeft: tokens.spacingHorizontalXS, paddingRight: 0, paddingTop: 0, paddingBottom: 0, verticalAlign: "baseline", fontWeight: tokens.fontWeightRegular, color: tokens.colorBrandForeground1 },
  errorDetails: { display: "block", marginTop: tokens.spacingVerticalXS, whiteSpace: "pre-line", overflowWrap: "anywhere", color: tokens.colorNeutralForeground2 },
  waiting: { display: "inline-flex", alignItems: "center", color: tokens.colorNeutralForeground3 },
  // Long result titles (agent · date) wrap instead of overflowing.
  crumbCurrent: { whiteSpace: "normal", textAlign: "start", height: "auto" },
  // Same as Model Assessment: some Fluent builds render BreadcrumbButton with button borders. No bottom margin: the
  // breadcrumb's and title row's own heights already separate them.
  breadcrumb: { "& .fui-BreadcrumbButton": { border: "none", backgroundColor: "transparent" } },
  // overflow visible: inline dropdown popups must not be clipped by the card.
  sectionCard: { width: "100%", boxSizing: "border-box", overflow: "visible" },
  sectionBody: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM, paddingBottom: tokens.spacingVerticalXS },
  heading: { margin: 0 },
  sectionTitle: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  srOnly: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
});

export type UiState = "loading" | "ready" | "empty" | "error";

/** View root carrying the AppBuilderV2 screen-state contract (the page <main> is owned by the app layout). */
export function ScreenSection({ screenId, uiState, label, children }: { screenId: string; uiState: UiState; label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    // tabIndex -1: the tab moves focus here when the view changes.
    <section className={styles.section} data-screen-id={screenId} data-ui-state={uiState} aria-label={label} tabIndex={-1}>
      {children}
    </section>
  );
}

const COMPACT_UNRATED_LABEL: Partial<Record<CvBand, string>> = { insufficient: "Too few runs", error: "Errors" };

/**
 * CV value with its band; always includes text, never colour alone. `compact` shortens the unrated labels for narrow
 * columns, and shows a CV still waiting for agent time as the same hourglass the run cells use.
 */
export function CvBadge({ band, cv, compact }: { band: CvBand; cv: number | null; compact?: boolean }) {
  const styles = useStyles();
  if (compact && band === "awaiting") {
    return (
      <Tooltip content={CV_BAND_LABEL.awaiting} relationship="description" withArrow>
        <span tabIndex={0} className={styles.waiting}>
          <HourglassHalf16Regular aria-hidden /><span className={styles.srOnly}>{CV_BAND_LABEL.awaiting}</span>
        </span>
      </Tooltip>
    );
  }
  const unrated = isUnratedBand(band);
  const shortLabel = compact && unrated ? COMPACT_UNRATED_LABEL[band] : undefined;
  const text = unrated ? (shortLabel ?? CV_BAND_LABEL[band]) : `${formatCv(cv)} · ${CV_BAND_LABEL[band].split(" ")[0]}`;
  return (
    <Badge className={styles.badge} appearance="tint" shape="rounded" color={CV_BAND_COLOR[band]}>
      {shortLabel ? <><span aria-hidden>{shortLabel}</span><span className={styles.srOnly}>{CV_BAND_LABEL[band]}</span></> : text}
      {!unrated && <span className={styles.srOnly}> variation</span>}
    </Badge>
  );
}

/**
 * "Advanced Testing › Response Analyzer [› <trail…>] [› <current>]", styled like Model Assessment's breadcrumb.
 * Advanced Testing returns to the landing page; the feature crumb returns to the agents; `trail` crumbs (e.g. the agent's
 * results) go back to their screen.
 */
export function PageBreadcrumb({ current, onParent, trail = [] }: {
  current?: string; onParent?: () => void; trail?: { label: string; onClick: () => void }[];
}) {
  const styles = useStyles();
  const navigate = useNavigate();
  return (
    <Breadcrumb aria-label="Breadcrumb" className={styles.breadcrumb}>
      <BreadcrumbItem><BreadcrumbButton onClick={() => navigate("/advanced-testing")}>Advanced Testing</BreadcrumbButton></BreadcrumbItem>
      <BreadcrumbDivider />
      {current ? (
        <>
          <BreadcrumbItem><BreadcrumbButton onClick={onParent}>{FEATURE_NAME}</BreadcrumbButton></BreadcrumbItem>
          <BreadcrumbDivider />
          {trail.map((crumb) => (
            <Fragment key={crumb.label}>
              <BreadcrumbItem><BreadcrumbButton onClick={crumb.onClick}>{crumb.label}</BreadcrumbButton></BreadcrumbItem>
              <BreadcrumbDivider />
            </Fragment>
          ))}
          <BreadcrumbItem><BreadcrumbButton className={styles.crumbCurrent} current>{current}</BreadcrumbButton></BreadcrumbItem>
        </>
      ) : onParent ? (
        // Sub-views (an agent's analysis or results) end at the feature, which leads back to the agents.
        <BreadcrumbItem><BreadcrumbButton onClick={onParent}>{FEATURE_NAME}</BreadcrumbButton></BreadcrumbItem>
      ) : (
        <BreadcrumbItem><BreadcrumbButton current>{FEATURE_NAME}</BreadcrumbButton></BreadcrumbItem>
      )}
    </Breadcrumb>
  );
}

/** Subtle back arrow before the page title (same as Model Assessment). */
export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  const styles = useStyles();
  return <Button appearance="subtle" icon={<ArrowLeft20Regular />} aria-label={label} onClick={onClick} className={styles.backButton} />;
}

/**
 * Landing header, same layout as Model Assessment: breadcrumb, then back arrow, Title2, PREVIEW badge and the
 * metered-action chip, with the page actions, Settings (when `onSettings` is given) and a Help popover on the right.
 */
export function PageHeader({ help, actions, onSettings }: { help: ReactNode; actions?: ReactNode; onSettings?: () => void }) {
  const styles = useStyles();
  const navigate = useNavigate();
  return (
    <div>
      <PageBreadcrumb />
      <div className={styles.headerRow}>
        <BackButton label="Back to Advanced Testing" onClick={() => navigate("/advanced-testing")} />
        <Title2 as="h1">{FEATURE_NAME}</Title2>
        <Badge appearance="tint" color="brand" shape="rounded" size="large">PREVIEW</Badge>
        <MeteredActionChip meter="credits"
          description="Every prompt is sent to the agent once per run, and each answer uses Copilot Credits like any other message." />
        <div className={styles.headerActions}>
          {actions}
          {onSettings && (
            <Tooltip content="Settings" relationship="label" withArrow>
              <Button appearance="subtle" icon={<SettingsRegular />} aria-label="Settings" onClick={onSettings} />
            </Tooltip>
          )}
          <Popover positioning="below-end" withArrow>
            <PopoverTrigger disableButtonEnhancement>
              <Tooltip content="Help" relationship="label" withArrow>
                <Button appearance="subtle" icon={<QuestionCircleRegular />} aria-label="Help" />
              </Tooltip>
            </PopoverTrigger>
            <PopoverSurface aria-label={`About ${FEATURE_NAME}`} className={styles.help}>{help}</PopoverSurface>
          </Popover>
        </div>
      </div>
    </div>
  );
}

/** Card with a heading (same look as the table cards) for a form section; its description is in an info tooltip. */
export function SectionCard({ title, description, headingLevel = "h2", action, children }: {
  title: string; description?: string; headingLevel?: "h2" | "h3"; action?: ReactElement; children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <Card appearance="filled" className={styles.sectionCard}>
      <CardHeader
        header={
          <div className={styles.sectionTitle}>
            <Body1Strong as={headingLevel} className={styles.heading}>{title}</Body1Strong>
            {description && <InfoButton aria-label={`About ${title}`} info={description} inline={false} />}
          </div>
        }
        action={action}
      />
      <div className={styles.sectionBody}>{children}</div>
    </Card>
  );
}

/** Shown when the app runs outside Power Apps, where the sample-data service is used. */
export function SampleDataBanner() {
  return (
    <MessageBar intent="info">
      <MessageBarBody>
        <MessageBarTitle>Sample data</MessageBarTitle>
        The app is running outside Power Apps, so this page shows sample data. Nothing is saved to Dataverse and no prompts are sent to agents.
      </MessageBarBody>
    </MessageBar>
  );
}

const STATUS_COLOR: Record<BenchmarkStatus, "informative" | "brand" | "success" | "danger"> = {
  running: "brand", completed: "success", cancelled: "informative", failed: "danger",
};

/** Test status as a tinted badge (text, never colour alone). */
export function TestStatusBadge({ status, size }: { status: BenchmarkStatus; size?: "small" | "medium" }) {
  return <Badge appearance="tint" shape="rounded" size={size} color={STATUS_COLOR[status]}>{BENCHMARK_STATUS_LABEL[status]}</Badge>;
}

/**
 * One line of text that ends with "…" only when it doesn't fit, and then shows the whole text in a tooltip. The parent
 * must let it shrink (min-width: 0 in a flex row).
 */
export function TruncatedText({ text, className }: { text: string; className?: string }) {
  const styles = useStyles();
  const ref = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);
  const [hovered, setHovered] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setTruncated(el.scrollWidth > el.clientWidth);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);
  // Always the same element under the Tooltip (only its visibility changes), so the observed span is never replaced.
  // Focusable only when truncated, so keyboard users can reach the tooltip with the full text.
  return (
    <Tooltip content={text} relationship="description" withArrow visible={truncated && hovered}
      onVisibleChange={(_, data) => setHovered(data.visible)}>
      <span ref={ref} tabIndex={truncated ? 0 : undefined} className={mergeClasses(styles.truncated, className)}>{text}</span>
    </Tooltip>
  );
}

/** Characters of a long text shown before "Show more". */
export const EXPANDABLE_TEXT_LIMIT = 150;

/**
 * A long text cut after EXPANDABLE_TEXT_LIMIT characters (at a word boundary) with "Show more" / "Show less"; short
 * texts are shown whole. `renderText` wraps the shown part (e.g. a link that opens the editor).
 */
export function ExpandableText({ text, renderText }: { text: string; renderText?: (shown: string) => ReactNode }) {
  const styles = useStyles();
  const textId = useId("expandable-text");
  const [expanded, setExpanded] = useState(false);
  const long = text.length > EXPANDABLE_TEXT_LIMIT;
  const cut = text.slice(0, EXPANDABLE_TEXT_LIMIT);
  const shown = !long || expanded ? text : `${cut.slice(0, Math.max(cut.lastIndexOf(" "), EXPANDABLE_TEXT_LIMIT / 2)).trimEnd()}…`;
  return (
    <span>
      <span id={textId}>{renderText ? renderText(shown) : shown}</span>
      {long && (
        // W3C disclosure pattern: a native button with aria-expanded and aria-controls. A low-emphasis transparent
        // Button, not a Link, because it doesn't navigate (Fluent Link usage); approved exception to the local
        // Button.md show/hide rule.
        <Button appearance="transparent" size="small" className={styles.moreButton} aria-expanded={expanded} aria-controls={textId}
          onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Show less" : "Show more"}
        </Button>
      )}
    </span>
  );
}

/**
 * An error's service text (DataverseError `details`) as technical details: only its first part (what failed and why,
 * without a plug-in's exception trace), cut short with Show more when long; nothing without it.
 */
export function ErrorDetails({ error }: { error: unknown }) {
  const styles = useStyles();
  const raw = (error as { details?: string } | null)?.details;
  const details = raw ? shortServiceText(raw) : "";
  return details ? <Caption1 className={styles.errorDetails}>Technical details: <ExpandableText text={details} /></Caption1> : null;
}

/**
 * A text cut after `lines` lines with "Show more" / "Show less" when it's longer (measured, so it fits any width).
 * `uniform`: always takes `lines` lines plus the Show more row, so boxes side by side have the same size whatever their
 * text (Compare runs). `renderText` wraps the cut text (e.g. a button that opens the editor); Show more stays below it.
 */
export function ClampedText({ text, lines = 3, uniform = false, lineHeight = tokens.lineHeightBase300, renderText, content }: {
  text: string; lines?: number; uniform?: boolean; lineHeight?: string; renderText?: (clamped: ReactNode) => ReactNode;
  /** Shown instead of the plain text, e.g. the text formatted (`text` is what it's made from). */
  content?: ReactNode;
}) {
  const styles = useStyles();
  const textId = useId("clamped-text");
  const ref = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, expanded]);
  const height = `calc(${lineHeight} * ${lines})`;
  const clamped = (
    <span ref={ref} id={textId} className={expanded ? styles.unclamped : styles.clamped}
      style={{ lineHeight, ...(expanded ? {} : { WebkitLineClamp: lines, maxHeight: height }), ...(uniform && !expanded ? { minHeight: height } : {}) }}>
      {content ?? text}
    </span>
  );
  return (
    <>
      {renderText ? renderText(clamped) : clamped}
      {(overflows || expanded || uniform) && (
        <span className={styles.moreRow}>
          {(overflows || expanded) && (
            // W3C disclosure pattern, as ExpandableText.
            <Button appearance="transparent" size="small" className={styles.moreButtonBlock} aria-expanded={expanded} aria-controls={textId}
              onClick={() => setExpanded((v) => !v)}>
              {expanded ? "Show less" : "Show more"}
            </Button>
          )}
        </span>
      )}
    </>
  );
}

interface ToolbarActionProps {
  label: string;
  icon: ReactElement;
  onClick: () => void;
  appearance?: "primary" | "subtle";
  disabled?: boolean;
}

/**
 * Toolbar button that collapses to icon-only (with tooltip) on small screens. It is a Fluent
 * restore-focus target, so dialogs and drawers it opens return focus to it when they close.
 */
export function ToolbarAction({ label, icon, onClick, appearance = "subtle", disabled }: ToolbarActionProps) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const restoreFocus = useRestoreFocusTarget();
  if (!narrow) {
    // disabledFocusable: when an action disables its own button (e.g. Delete clears the selection), focus stays on it.
    return <ToolbarButton {...restoreFocus} appearance={appearance} icon={icon} disabledFocusable={disabled} onClick={onClick}>{label}</ToolbarButton>;
  }
  return (
    <Tooltip content={label} relationship="label">
      <ToolbarButton {...restoreFocus} appearance={appearance} icon={icon} disabledFocusable={disabled} onClick={onClick} />
    </Tooltip>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmText: string;
  cancelText?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmation for destructive actions (AppBuilderV2 Dialog.md): secondary Cancel, then the standard primary confirm
 * button (no custom colour); focus starts on the safe action.
 */
export function ConfirmDialog({ open, title, message, confirmText, cancelText = "Cancel", busy, onConfirm, onCancel }: ConfirmDialogProps) {
  const messageId = useId("confirm-message");
  useKeepNavInPlace(open);
  return (
    <Dialog open={open} modalType="alert" onOpenChange={(_, d) => !d.open && onCancel()}>
      <DialogSurface aria-describedby={messageId}>
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} onClick={onCancel} />}>{title}</DialogTitle>
          <DialogContent>
            <Body1 id={messageId}>{message}</Body1>
          </DialogContent>
          <DialogActions>
            {/* Fluent: primary first in reading order; focus starts on the safe choice. */}
            <Button appearance="primary" onClick={onConfirm} disabled={busy}>{confirmText}</Button>
            <Button appearance="secondary" onClick={onCancel} autoFocus>{cancelText}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
