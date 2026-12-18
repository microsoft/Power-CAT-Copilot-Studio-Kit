import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Body1,
  Button,
  Caption1,
  CounterBadge,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { ChevronDownRegular, ChevronUpRegular, DocumentRegular, DocumentTextRegular, ImageRegular } from '@fluentui/react-icons';
import { findingLocations, formatSize, skillFiles } from '../skillRiskLogic';
import type { SkillFileView, SkillRiskEntry } from '../skillRiskLogic';

const useStyles = makeStyles({
  root: {
    display: 'grid',
    gridTemplateColumns: 'minmax(200px, 260px) minmax(0, 1fr)',
    height: '480px',
    minWidth: 0,
    overflow: 'hidden',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
    '@media (max-width: 720px)': { gridTemplateColumns: 'minmax(0, 1fr)', height: 'auto' },
  },
  sidebar: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  sidebarHead: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minHeight: '44px',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    color: tokens.colorNeutralForeground3,
  },
  sidebarTitle: { fontWeight: tokens.fontWeightSemibold, textTransform: 'uppercase', letterSpacing: '0.04em' },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    flex: 1,
    minHeight: 0,
    padding: `0 ${tokens.spacingHorizontalS} ${tokens.spacingVerticalS}`,
    overflowY: 'auto',
    '@media (max-width: 720px)': { maxHeight: '200px' },
  },
  file: {
    position: 'relative',
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalXXS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: 'transparent',
    textAlign: 'left',
    cursor: 'pointer',
    color: tokens.colorNeutralForeground2,
    transitionProperty: 'background-color, box-shadow',
    transitionDuration: tokens.durationFaster,
    ':hover': { backgroundColor: tokens.colorNeutralBackground2Hover, color: tokens.colorNeutralForeground1 },
    ':active': { backgroundColor: tokens.colorNeutralBackground2Pressed },
    ':focus-visible': {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '-2px',
    },
  },
  selected: {
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    boxShadow: tokens.shadow4,
    ':hover': { backgroundColor: tokens.colorNeutralBackground1 },
    ':active': { backgroundColor: tokens.colorNeutralBackground1 },
    '::before': {
      content: '""',
      position: 'absolute',
      left: 0,
      top: '50%',
      width: '3px',
      height: '18px',
      transform: 'translateY(-50%)',
      borderRadius: tokens.borderRadiusCircular,
      backgroundColor: tokens.colorCompoundBrandStroke,
    },
  },
  fileIcon: { display: 'flex', fontSize: '20px', color: tokens.colorNeutralForeground3 },
  selectedIcon: { color: tokens.colorBrandForeground1 },
  fileName: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left', fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200 },
  selectedName: { fontWeight: tokens.fontWeightSemibold },
  fileMeta: { gridColumn: '2 / 4', color: tokens.colorNeutralForeground3 },
  viewer: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    minHeight: 0,
    borderLeft: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
    '@media (max-width: 720px)': { borderLeft: 'none', borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}` },
  },
  viewerHead: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
    minHeight: '44px',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
  },
  path: { minWidth: 0, fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  navigator: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalXXS, marginLeft: 'auto' },
  muted: { color: tokens.colorNeutralForeground3 },
  code: {
    position: 'relative',
    flex: 1,
    minHeight: 0,
    margin: 0,
    overflow: 'auto',
    scrollbarGutter: 'stable',
    paddingBlock: tokens.spacingVerticalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    '@media (max-width: 720px)': { maxHeight: '420px' },
  },
  line: { display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr)', minHeight: tokens.lineHeightBase300, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  lineNo: {
    paddingRight: tokens.spacingHorizontalS,
    textAlign: 'right',
    color: tokens.colorNeutralForeground4,
    userSelect: 'none',
  },
  lineText: { paddingInline: tokens.spacingHorizontalM },
  flagged: {
    backgroundColor: tokens.colorPaletteRedBackground1,
    '& > span:first-child': { color: tokens.colorPaletteRedForeground1, fontWeight: tokens.fontWeightSemibold },
  },
  activeLine: { boxShadow: `inset 3px 0 0 ${tokens.colorPaletteRedBorderActive}` },
  empty: { padding: tokens.spacingHorizontalM, color: tokens.colorNeutralForeground3 },
});

function fileIcon(file: SkillFileView) {
  if (file.kind === 'binary') return <ImageRegular />;
  if (/\.(md|markdown|txt)$/i.test(file.path)) return <DocumentTextRegular />;
  return <DocumentRegular />;
}

const kindLabel = (file: SkillFileView) =>
  file.kind === 'binary' ? 'Binary' : file.kind === 'omitted' ? 'Not collected' : (file.path.split('.').pop() ?? 'text').toUpperCase();

interface SkillFilesViewProps {
  entry: SkillRiskEntry;
  /** File to open first; defaults to the first file with findings. */
  initialPath?: string;
  /** Flagged line to scroll to first; defaults to the file's first flagged line. */
  initialLine?: number;
}

/** "3 findings · 2 on highlighted lines · 1 for the whole file", so the count matches the Findings tab. */
function findingSummary(file: SkillFileView, hasLine: (findingId: string) => boolean): string {
  const total = file.findings.length;
  const onLines = file.findings.filter((f) => hasLine(f.id)).length;
  const parts = [`${total} ${total === 1 ? 'finding' : 'findings'}`];
  if (onLines > 0 && onLines < total) parts.push(`${onLines} on highlighted ${onLines === 1 ? 'line' : 'lines'}`);
  if (onLines < total) parts.push(`${total - onLines} for the whole file`);
  return parts.join(' · ');
}

/** File list of one skill (SKILL.md and its package) with a content viewer; lines with findings are highlighted. */
export function SkillFilesView({ entry, initialPath, initialLine }: SkillFilesViewProps) {
  const styles = useStyles();
  const files = useMemo(() => skillFiles(entry), [entry]);
  const locations = useMemo(() => findingLocations(files), [files]);
  const [selectedPath, setSelectedPath] = useState<string | undefined>(
    () => (files.find((f) => f.path === initialPath) ?? files.find((f) => f.findings.length > 0) ?? files[0])?.path,
  );
  const selected = files.find((f) => f.path === selectedPath) ?? files[0];
  const [activeIndex, setActiveIndex] = useState(() => Math.max(0, initialLine === undefined ? 0 : selected?.flaggedLines.indexOf(initialLine) ?? 0));
  // Bumped on every navigation so the viewer scrolls again even when the target line is unchanged.
  const [jump, setJump] = useState(0);
  const codeRef = useRef<HTMLPreElement>(null);

  const flaggedLines = selected?.flaggedLines ?? [];
  const activeLine = flaggedLines[Math.min(activeIndex, flaggedLines.length - 1)];

  useEffect(() => {
    const code = codeRef.current;
    if (!code) return;
    const target = activeLine === undefined ? null : code.querySelector<HTMLElement>(`[data-line="${activeLine}"]`);
    code.scrollTop = target ? Math.max(0, target.offsetTop - code.clientHeight / 3) : 0;
  }, [selected?.path, activeLine, jump]);

  if (files.length === 0) {
    return <Body1 className={styles.empty}>No file content was collected for this skill.</Body1>;
  }

  const flagged = new Set(flaggedLines);
  const selectFile = (path: string) => {
    setSelectedPath(path);
    setActiveIndex(0);
  };
  const step = (delta: number) => {
    const count = flaggedLines.length;
    setActiveIndex((index) => (Math.min(index, count - 1) + delta + count) % count);
    setJump((n) => n + 1);
  };
  const currentIndex = Math.min(activeIndex, flaggedLines.length - 1);

  return (
    <div className={styles.root}>
      <div className={styles.sidebar}>
        <div className={styles.sidebarHead}>
          <Caption1 className={styles.sidebarTitle}>Files</Caption1>
          <CounterBadge count={files.length} showZero size="small" appearance="ghost" color="informative" />
        </div>
        <div className={styles.list} role="listbox" aria-label={`Files in ${entry.skill.Name}`}>
          {files.map((file) => {
            const isSelected = file.path === selected?.path;
            return (
              <button
                key={file.path}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={mergeClasses(styles.file, isSelected && styles.selected)}
                onClick={() => selectFile(file.path)}
              >
                <span className={mergeClasses(styles.fileIcon, isSelected && styles.selectedIcon)} aria-hidden>{fileIcon(file)}</span>
                <span className={mergeClasses(styles.fileName, isSelected && styles.selectedName)} title={file.path}>{file.path}</span>
                {file.findings.length > 0 ? (
                  <Tooltip content={`${file.findings.length} ${file.findings.length === 1 ? 'finding' : 'findings'}`} relationship="label">
                    <CounterBadge count={file.findings.length} appearance="filled" color="danger" size="small" />
                  </Tooltip>
                ) : <span />}
                <Caption1 className={styles.fileMeta}>{kindLabel(file)} · {formatSize(file.sizeBytes)}</Caption1>
              </button>
            );
          })}
        </div>
      </div>

      {selected && (
        <div className={styles.viewer}>
          <div className={styles.viewerHead}>
            <span className={styles.path} title={selected.path}>{selected.path}</span>
            <Caption1 className={styles.muted}>
              {kindLabel(selected)} · {formatSize(selected.sizeBytes)}
              {selected.kind === 'text' && ` · ${selected.content.split('\n').length} lines`}
            </Caption1>
            {selected.findings.length > 0 && (
              <Badge appearance="tint" color="danger" size="small">
                {findingSummary(selected, (id) => locations.get(id)?.line !== undefined)}
              </Badge>
            )}
            {selected.kind === 'text' && activeLine !== undefined && (
              <span className={styles.navigator}>
                <Caption1 className={styles.muted} aria-live="polite">
                  Line {activeLine}
                  {flaggedLines.length > 1 ? ` (${currentIndex + 1} of ${flaggedLines.length})` : ''}
                </Caption1>
                <Tooltip content="Previous flagged line" relationship="label">
                  <Button size="small" appearance="subtle" icon={<ChevronUpRegular />} onClick={() => step(-1)} />
                </Tooltip>
                <Tooltip content="Next flagged line" relationship="label">
                  <Button size="small" appearance="subtle" icon={<ChevronDownRegular />} onClick={() => step(1)} />
                </Tooltip>
              </span>
            )}
          </div>
          {selected.kind === 'binary' && <Body1 className={styles.empty}>Binary file. Content is not shown and is not scanned.</Body1>}
          {selected.kind === 'omitted' && <Body1 className={styles.empty}>The file content was not collected by the inventory sync, so it was not scanned.</Body1>}
          {selected.kind === 'text' && (
            <pre ref={codeRef} className={styles.code} aria-label={`Content of ${selected.path}`}>
              {selected.content.split('\n').map((text, i) => (
                <div
                  key={i}
                  data-line={i + 1}
                  className={mergeClasses(styles.line, flagged.has(i + 1) && styles.flagged, i + 1 === activeLine && styles.activeLine)}
                >
                  <span className={styles.lineNo}>{i + 1}</span>
                  <span className={styles.lineText}>{text || ' '}</span>
                </div>
              ))}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
