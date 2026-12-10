import { makeStyles } from '@fluentui/react-components';
import { GridPagination, type GridPaginationProps } from '../../../shared/components/GridPagination';
import { fieldCorners } from '../theme/assessmentSelectStyles';

export type AssessmentPaginationProps = GridPaginationProps;

const useStyles = makeStyles({ pageSize: fieldCorners });

/** The shared grid pagination, with the Model Assessment field corners on its Items per page dropdown. */
export function AssessmentPagination(props: AssessmentPaginationProps) {
  const styles = useStyles();
  return <GridPagination {...props} pageSizeClassName={styles.pageSize} />;
}