import { Fragment } from 'react';
import {
  Breadcrumb,
  BreadcrumbButton,
  BreadcrumbDivider,
  BreadcrumbItem,
  makeStyles,
  type BreadcrumbButtonProps,
} from '@fluentui/react-components';

interface ComplianceBreadcrumbItem {
  label: string;
  onClick?: () => void;
}

const useStyles = makeStyles({
  root: { minWidth: 0 },
});

/** Location path for the pages nested under the Compliance Hub. */
export function ComplianceBreadcrumb({ items }: { items: ComplianceBreadcrumbItem[] }) {
  const styles = useStyles();
  return (
    <Breadcrumb className={styles.root} aria-label="Compliance Hub navigation">
      {items.map((item, index) => {
        const current = index === items.length - 1;
        // This Fluent version doesn't default BreadcrumbButton to "subtle" and its type doesn't list appearance.
        const buttonProps = {
          current,
          onClick: current ? undefined : item.onClick,
          appearance: 'subtle',
        } as unknown as BreadcrumbButtonProps;
        return (
          <Fragment key={`${item.label}-${index}`}>
            {index > 0 && <BreadcrumbDivider />}
            <BreadcrumbItem>
              <BreadcrumbButton {...buttonProps}>{item.label}</BreadcrumbButton>
            </BreadcrumbItem>
          </Fragment>
        );
      })}
    </Breadcrumb>
  );
}
