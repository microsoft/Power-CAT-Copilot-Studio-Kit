import { useMemo, useState } from 'react';
import {
  Badge,
  Body1,
  Caption1,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { DocumentRegular, DocumentTextRegular, ImageRegular, WarningRegular } from '@fluentui/react-icons';
import { formatSize, skillFiles } from '../skillRiskLogic';
import type { SkillFileView, SkillRiskEntry } from '../skillRiskLogic';

const useStyles = makeStyles({
  root: {
    display: 'grid',
    gridTemplateColumns: 'minmax(220px, 300px) minmax(0, 1fr)',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    overflow: 'hidden',
    minHeight: '220px',
    minWidth: 0,
    '@media (max-width: 720px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    padding: tokens.spacingHorizontalS,
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground2,
    maxHeight: '420px',
    overflowY: 'auto',
    '@media (max-width: 720px)': {
      maxHeight: '200px',
      borderRight: 'none',
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    },
  },
  file: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    textAlign: 'left',
    cursor: 'pointer',
    color: tokens.colorNeutralForeground1,
    ':hover': { backgroundColor: tokens.colorNeutralBackground2Hover },
    ':focus-visible': {
      outline: `2px solid ${tokens.colorBrandStroke1}`,
      outlineOffset: '-2px',
    },
  },
  selected: {
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: `inset 3px 0 0 ${tokens.colorBrandStroke1}`,
    ':hover': { backgroundColor: tokens.colorNeutralBackground1 },
  },
  fileName: { minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left', fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200 },
  fileMeta: { gridColumn: '2 / 4', color: tokens.colorNeutralForeground3 },
  viewer: { display: 'flex', flexDirection: 'column', minWidth: 0, backgroundColor: tokens.colorNeutralBackground1 },
  viewerHead: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
    minHeight: '52px',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  path: { minWidth: 0, fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  muted: { color: tokens.colorNeutralForeground3 },
  code: {
    margin: 0,
    maxHeight: '420px',
    overflow: 'auto',
    scrollbarGutter: 'stable',
    paddingBlock: tokens.spacingVerticalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
  },
  line: { display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr)', minHeight: tokens.lineHeightBase300, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  lineNo: {
    paddingRight: tokens.spacingHorizontalS,
    textAlign: 'right',
    color: tokens.colorNeutralForeground4,
    userSelect: 'none',
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  lineText: { paddingInline: tokens.spacingHorizontalM },
  flagged: {
    backgroundColor: tokens.colorPaletteRedBackground1,
    '& > span:first-child': { color: tokens.colorPaletteRedForeground1, fontWeight: tokens.fontWeightSemibold },
  },
  empty: { padding: tokens.spacingHorizontalM, color: tokens.colorNeutralForeground3 },
});

function fileIcon(file: SkillFileView) {
  if (file.kind === 'binary') return <ImageRegular />;
  if (/\.(md|markdown|txt)$/i.test(file.path)) return <DocumentTextRegular />;
  return <DocumentRegular />;
}

const kindLabel = (file: SkillFileView) =>
  file.kind === 'binary' ? 'Binary' : file.kind === 'omitted' ? 'Not collected' : (file.path.split('.').pop() ?? 'text').toUpperCase();

/** File list of one skill (SKILL.md and its package) with a content viewer; lines with findings are highlighted. */
export function SkillFilesView({ entry }: { entry: SkillRiskEntry }) {
  const styles = useStyles();
  const files = useMemo(() => skillFiles(entry), [entry]);
  const [selectedPath, setSelectedPath] = useState<string | undefined>(
    () => (files.find((f) => f.findings.length > 0) ?? files[0])?.path,
  );
  const selected = files.find((f) => f.path === selectedPath) ?? files[0];

  if (files.length === 0) {
    return <Body1 className={styles.empty}>No file content was collected for this skill.</Body1>;
  }

  const flagged = new Set(selected?.flaggedLines ?? []);

  return (
    <div className={styles.root}>
      <div className={styles.list} role="listbox" aria-label={`Files in ${entry.skill.Name}`}>
        {files.map((file) => (
          <button
            key={file.path}
            type="button"
            role="option"
            aria-selected={file.path === selected?.path}
            className={mergeClasses(styles.file, file.path === selected?.path && styles.selected)}
            onClick={() => setSelectedPath(file.path)}
          >
            {fileIcon(file)}
            <span className={styles.fileName} title={file.path}>{file.path}</span>
            {file.findings.length > 0 ? (
              <Tooltip content={`${file.findings.length} ${file.findings.length === 1 ? 'finding' : 'findings'}`} relationship="label">
                <Badge appearance="filled" color="danger" size="small" icon={<WarningRegular />}>{file.findings.length}</Badge>
              </Tooltip>
            ) : <span />}
            <Caption1 className={styles.fileMeta}>{kindLabel(file)} · {formatSize(file.sizeBytes)}</Caption1>
          </button>
        ))}
      </div>

      {selected && (
        <div className={styles.viewer}>
          <div className={styles.viewerHead}>
            <span className={styles.path} title={selected.path}>{selected.path}</span>
            <Caption1 className={styles.muted}>
              {kindLabel(selected)} · {formatSize(selected.sizeBytes)}
              {selected.kind === 'text' && ` · ${selected.content.split('\n').length} lines`}
            </Caption1>
            {selected.flaggedLines.length > 0 && (
              <Badge appearance="tint" color="danger" size="small">
                {selected.flaggedLines.length} flagged {selected.flaggedLines.length === 1 ? 'line' : 'lines'}
              </Badge>
            )}
          </div>
          {selected.kind === 'binary' && <Body1 className={styles.empty}>Binary file. Content is not shown and is not scanned.</Body1>}
          {selected.kind === 'omitted' && <Body1 className={styles.empty}>The file content was not collected by the inventory sync, so it was not scanned.</Body1>}
          {selected.kind === 'text' && (
            <pre className={styles.code} aria-label={`Content of ${selected.path}`}>
              {selected.content.split('\n').map((text, i) => (
                <div key={i} className={mergeClasses(styles.line, flagged.has(i + 1) && styles.flagged)}>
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
