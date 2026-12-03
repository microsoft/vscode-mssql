// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// App.tsx renders <AppShell> with theme.ts. Your own screens can use the parts below, e.g. a
// <PageHeader>, a <Badge>, or useTable() for a table's rows with create, update, and remove.

import "./kit.css";

export { AppShell, chooseLayout } from "./AppShell";
export type { AppStatus, AppTheme, Layout } from "./AppShell";
export { TablePage } from "./TablePage";
export {
    Badge,
    Drawer,
    Empty,
    Icon,
    PageHeader,
    RowDrawer,
    SearchBox,
    useTable,
    ViewSwitch,
} from "./ui";
export type { IconName, TableData, TableView } from "./ui";
export { BoardView } from "./views/Board";
export { CalendarView } from "./views/Calendar";
export { DashboardView } from "./views/Dashboard";
export { GridView } from "./views/Grid";
export { RecordsView } from "./views/Records";
export { dateField, statusField, titleField, toneOf } from "./fields";
