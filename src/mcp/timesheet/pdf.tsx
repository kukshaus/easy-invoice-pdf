/* eslint-disable jsx-a11y/alt-text -- react-pdf's Image is not an <img> and takes no alt */
import {
  Document,
  Font,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer/lib/react-pdf.browser";
import { existsSync } from "node:fs";
import { type McpConfig } from "../config";
import {
  formatHours,
  formatPeriodDate,
  formatRowDate,
  type Timesheet,
} from "./model";

/**
 * The sheet mirrors the "Schedule 2" layout of the earlier, hand-made sheets:
 * company block and logo, contractor and period, a five-column table, the
 * total, and two signature lines.
 */

// The earlier sheets are set in Arial. The built-in Helvetica is the fallback
// on machines without it; it covers Latin-1 only.
const ARIAL = "/System/Library/Fonts/Supplemental/Arial.ttf";
const ARIAL_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf";
const ARIAL_ITALIC = "/System/Library/Fonts/Supplemental/Arial Italic.ttf";
const hasArial = [ARIAL, ARIAL_BOLD, ARIAL_ITALIC].every((file) =>
  existsSync(file),
);

if (hasArial) {
  Font.register({
    family: "Arial",
    fonts: [
      { src: ARIAL },
      { src: ARIAL_BOLD, fontWeight: 700 },
      { src: ARIAL_ITALIC, fontStyle: "italic" },
    ],
  });
}

// Long ticket lists should wrap at spaces, never be hyphenated mid-word
Font.registerHyphenationCallback((word) => [word]);

const BORDER = "#000000";

const styles = StyleSheet.create({
  page: {
    fontFamily: hasArial ? "Arial" : "Helvetica",
    fontSize: 7.5,
    paddingTop: 36,
    paddingBottom: 40,
    paddingHorizontal: 40,
    color: "#000000",
  },
  bold: { fontWeight: 700 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    minHeight: 62,
  },
  companyLine: { fontSize: 6.5, fontWeight: 700, lineHeight: 1.35 },
  logo: { width: 66, height: 58, objectFit: "contain" },
  title: { fontSize: 11, fontWeight: 700, marginTop: 14 },
  subtitle: {
    fontSize: 6.5,
    fontFamily: hasArial ? "Arial" : "Helvetica-Oblique",
    fontStyle: hasArial ? "italic" : "normal",
    marginTop: 3,
  },
  metaRow: { flexDirection: "row", alignItems: "center", marginTop: 3 },
  metaLabel: { width: 78, fontWeight: 700 },
  highlight: {
    backgroundColor: "#fce5cd",
    paddingVertical: 2,
    paddingHorizontal: 6,
    minWidth: 62,
    textAlign: "center",
  },
  table: {
    marginTop: 10,
    borderTopWidth: 0.75,
    borderLeftWidth: 0.75,
    borderColor: BORDER,
  },
  row: { flexDirection: "row" },
  cell: {
    borderRightWidth: 0.75,
    borderBottomWidth: 0.75,
    borderColor: BORDER,
    paddingVertical: 2.5,
    paddingHorizontal: 3,
    justifyContent: "center",
  },
  headCell: {
    backgroundColor: "#d9d9d9",
    fontWeight: 700,
    textAlign: "center",
    paddingVertical: 4,
  },
  colDate: { width: "16%" },
  colTime: { width: "10%", textAlign: "center" },
  colHours: { width: "9%", textAlign: "center" },
  colText: { width: "55%" },
  totalRow: { flexDirection: "row", marginTop: 8 },
  signatures: { flexDirection: "row", marginTop: 26 },
  signatureBlock: { width: "50%" },
  signatureSpace: { height: 44, justifyContent: "flex-end" },
  signatureImage: { width: 90, height: 40, objectFit: "contain" },
  pageNumber: {
    position: "absolute",
    bottom: 18,
    right: 40,
    fontSize: 6.5,
    color: "#666666",
  },
});

export function TimesheetDocument({
  timesheet,
  settings,
}: {
  timesheet: Timesheet;
  settings: McpConfig["timesheet"];
}) {
  const hours = (value: number) =>
    formatHours(value, settings.decimalSeparator);

  return (
    <Document
      title={`${settings.title} ${timesheet.month}`}
      author={settings.contractor}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            {settings.companyLines.map((line) => (
              <Text key={line} style={styles.companyLine}>
                {line}
              </Text>
            ))}
          </View>
          {settings.logoPath ? (
            <Image src={settings.logoPath} style={styles.logo} />
          ) : null}
        </View>

        <Text style={styles.title}>{settings.title}</Text>
        {settings.subtitle ? (
          <Text style={styles.subtitle}>{settings.subtitle}</Text>
        ) : null}

        <View style={[styles.metaRow, { marginTop: 14 }]}>
          <Text style={styles.metaLabel}>Contractor:</Text>
          <Text>{settings.contractor}</Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Period from:</Text>
          <Text style={styles.highlight}>
            {formatPeriodDate(timesheet.periodStart)}
          </Text>
          <Text style={[styles.bold, { marginHorizontal: 6 }]}>to:</Text>
          <Text style={styles.highlight}>
            {formatPeriodDate(timesheet.periodEnd)}
          </Text>
        </View>

        <View style={styles.table}>
          <View style={styles.row} fixed>
            <Text style={[styles.cell, styles.headCell, styles.colDate]}>
              Date
            </Text>
            <Text style={[styles.cell, styles.headCell, styles.colTime]}>
              {"Start\n(from)"}
            </Text>
            <Text style={[styles.cell, styles.headCell, styles.colTime]}>
              Finish (to)
            </Text>
            <Text style={[styles.cell, styles.headCell, styles.colHours]}>
              Hours
            </Text>
            <Text style={[styles.cell, styles.headCell, styles.colText]}>
              Description of work done
            </Text>
          </View>

          {timesheet.rows.map((row, index) => (
            <View key={index} style={styles.row} wrap={false}>
              <Text style={[styles.cell, styles.colDate]}>
                {formatRowDate(row.date, settings.weekdayLanguage)}
              </Text>
              <Text style={[styles.cell, styles.colTime]}>{row.start}</Text>
              <Text style={[styles.cell, styles.colTime]}>{row.end}</Text>
              <Text style={[styles.cell, styles.colHours]}>
                {hours(row.hours)}
              </Text>
              <Text style={[styles.cell, styles.colText]}>
                {row.description}
              </Text>
            </View>
          ))}
        </View>

        <View wrap={false}>
          <View style={styles.totalRow}>
            <Text style={styles.colDate} />
            <Text style={styles.colTime} />
            <Text style={[styles.colTime, styles.bold]}>Total</Text>
            <Text style={[styles.colHours, styles.bold]}>
              {hours(timesheet.totalHours)}
            </Text>
          </View>

          <View style={styles.signatures}>
            <View style={styles.signatureBlock}>
              <View style={styles.signatureSpace}>
                {settings.signaturePath ? (
                  <Image
                    src={settings.signaturePath}
                    style={styles.signatureImage}
                  />
                ) : null}
              </View>
              <Text>{settings.contractorSignatureLabel}</Text>
            </View>
            <View style={styles.signatureBlock}>
              <View style={styles.signatureSpace} />
              <Text>{settings.companySignatureLabel}</Text>
            </View>
          </View>
        </View>

        <Text
          style={styles.pageNumber}
          fixed
          render={({ pageNumber, totalPages }) =>
            totalPages > 1 ? `Page ${pageNumber} of ${totalPages}` : ""
          }
        />
      </Page>
    </Document>
  );
}
