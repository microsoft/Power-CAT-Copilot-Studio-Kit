/**
 * KpiTabList - Conversation KPI tabs with Fluent overflow: tabs that don't
 * fit move into a "More tabs" menu (docs/fluent-ui-v9/Controls/Tablist.md).
 * The selected tab gets a higher priority so it always stays visible.
 */

import React from "react";
import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Overflow,
  OverflowItem,
  Tab,
  TabList,
  makeStyles,
  useIsOverflowItemVisible,
  useOverflowMenu,
  type SelectTabData,
  type SelectTabEvent,
} from "@fluentui/react-components";
import { MoreHorizontalRegular } from "@fluentui/react-icons";

const useStyles = makeStyles({
  // Overflow measures the TabList itself, so it must fill the row.
  tabList: {
    flex: "1 1 auto",
    minWidth: 0,
    flexWrap: "nowrap",
    overflow: "hidden",
  },
});

export interface KpiTab<T extends string> {
  id: T;
  label: string;
}

interface KpiTabListProps<T extends string> {
  tabs: ReadonlyArray<KpiTab<T>>;
  selectedTab: T;
  onTabSelect: (tab: T) => void;
}

function OverflowMenuItem<T extends string>({
  tab,
  onSelect,
}: {
  tab: KpiTab<T>;
  onSelect: (tab: T) => void;
}) {
  const isVisible = useIsOverflowItemVisible(tab.id);
  if (isVisible) return null;
  return <MenuItem onClick={() => onSelect(tab.id)}>{tab.label}</MenuItem>;
}

function OverflowMenu<T extends string>({
  tabs,
  onSelect,
}: {
  tabs: ReadonlyArray<KpiTab<T>>;
  onSelect: (tab: T) => void;
}) {
  const { ref, isOverflowing, overflowCount } = useOverflowMenu<HTMLButtonElement>();
  if (!isOverflowing) return null;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button
          appearance="transparent"
          ref={ref}
          icon={<MoreHorizontalRegular />}
          // A custom button inside a tablist needs role="tab" for screen readers.
          role="tab"
          aria-label={`${overflowCount} more tabs`}
        />
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {tabs.map((tab) => (
            <OverflowMenuItem key={tab.id} tab={tab} onSelect={onSelect} />
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

function KpiTabList<T extends string>({ tabs, selectedTab, onTabSelect }: KpiTabListProps<T>) {
  const styles = useStyles();
  const handleTabSelect = (_: SelectTabEvent, data: SelectTabData) =>
    onTabSelect(data.value as T);

  return (
    <Overflow minimumVisible={1}>
      <TabList
        appearance="subtle"
        size="medium"
        selectedValue={selectedTab}
        onTabSelect={handleTabSelect}
        className={styles.tabList}
      >
        {tabs.map((tab) => (
          <OverflowItem key={tab.id} id={tab.id} priority={tab.id === selectedTab ? 2 : 1}>
            <Tab value={tab.id}>{tab.label}</Tab>
          </OverflowItem>
        ))}
        <OverflowMenu tabs={tabs} onSelect={onTabSelect} />
      </TabList>
    </Overflow>
  );
}

export default KpiTabList;
