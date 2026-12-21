import { useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { mobileTheme } from "../lib/theme";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function parseDate(value?: string): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year!, month! - 1, day!, 12);
  return parsed.getFullYear() === year && parsed.getMonth() === month! - 1 && parsed.getDate() === day
    ? parsed
    : null;
}

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function NativeDatePicker({
  label,
  value,
  onChange,
  minimumDate,
  testID,
}: {
  label: string;
  value: string;
  onChange: (date: string) => void;
  minimumDate?: string;
  testID: string;
}) {
  const selected = parseDate(value);
  const minimum = parseDate(minimumDate);
  const [visible, setVisible] = useState(false);
  const [month, setMonth] = useState(() => {
    const initial = selected ?? minimum ?? new Date();
    return new Date(initial.getFullYear(), initial.getMonth(), 1, 12);
  });
  const days = useMemo(() => {
    const offset = month.getDay();
    const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(offset).fill(null), ...Array.from({ length }, (_, index) => index + 1)];
  }, [month]);

  const moveMonth = (step: number) => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + step, 1, 12));
  const monthTitle = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(month);

  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        style={styles.field}
        onPress={() => {
          const initial = selected ?? minimum ?? new Date();
          setMonth(new Date(initial.getFullYear(), initial.getMonth(), 1, 12));
          setVisible(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}${selected ? `, ${selected.toLocaleDateString()}` : ", choose date"}`}
        testID={testID}
      >
        <Text style={selected ? styles.value : styles.placeholder}>{selected ? selected.toLocaleDateString() : "Choose date"}</Text>
        <Text style={styles.calendarIcon} accessibilityElementsHidden>▦</Text>
      </TouchableOpacity>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <Pressable style={styles.backdrop} onPress={() => setVisible(false)}>
          <Pressable style={styles.dialog} accessibilityRole="none" onPress={(event) => event.stopPropagation()}>
            <Text style={styles.dialogTitle}>{label}</Text>
            <View style={styles.monthRow}>
              <TouchableOpacity
                style={styles.monthButton}
                onPress={() => moveMonth(-1)}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                testID={`${testID}-previous-month`}
              ><Text style={styles.monthArrow}>‹</Text></TouchableOpacity>
              <Text style={styles.monthTitle}>{monthTitle}</Text>
              <TouchableOpacity
                style={styles.monthButton}
                onPress={() => moveMonth(1)}
                accessibilityRole="button"
                accessibilityLabel="Next month"
                testID={`${testID}-next-month`}
              ><Text style={styles.monthArrow}>›</Text></TouchableOpacity>
            </View>
            <View style={styles.calendarGrid}>
              {WEEKDAYS.map((day, index) => <Text key={`${day}-${index}`} style={styles.weekday}>{day}</Text>)}
              {days.map((day, index) => {
                if (day == null) return <View key={`empty-${index}`} style={styles.dayCell} />;
                const date = new Date(month.getFullYear(), month.getMonth(), day, 12);
                const iso = formatDate(date);
                const disabled = Boolean(minimum && iso <= formatDate(minimum));
                const active = iso === value;
                return (
                  <TouchableOpacity
                    key={iso}
                    style={[styles.dayCell, active && styles.selectedDay]}
                    disabled={disabled}
                    onPress={() => { onChange(iso); setVisible(false); }}
                    accessibilityRole="button"
                    accessibilityLabel={date.toLocaleDateString()}
                    accessibilityState={{ selected: active, disabled }}
                    testID={`${testID}-${iso}`}
                  >
                    <Text style={[styles.dayText, active && styles.selectedDayText, disabled && styles.disabledDayText]}>{day}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity style={styles.doneButton} onPress={() => setVisible(false)} accessibilityRole="button">
              <Text style={styles.doneText}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: "600", color: mobileTheme.colors.text },
  field: { minHeight: 54, paddingHorizontal: 16, borderRadius: 20, backgroundColor: mobileTheme.colors.surfaceMuted, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  value: { color: mobileTheme.colors.text, fontSize: 16 },
  placeholder: { color: mobileTheme.colors.textMuted, fontSize: 16 },
  calendarIcon: { color: mobileTheme.colors.primaryStrong, fontSize: 22 },
  backdrop: { flex: 1, padding: 24, backgroundColor: "rgba(15, 23, 42, 0.48)", justifyContent: "center" },
  dialog: { backgroundColor: mobileTheme.colors.surface, borderRadius: 24, padding: 20, gap: 16, alignSelf: "center", width: "100%", maxWidth: 420 },
  dialogTitle: { color: mobileTheme.colors.text, fontSize: 18, fontWeight: "700" },
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  monthButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: mobileTheme.colors.surfaceMuted },
  monthArrow: { color: mobileTheme.colors.primaryStrong, fontSize: 30, lineHeight: 34 },
  monthTitle: { color: mobileTheme.colors.text, fontSize: 17, fontWeight: "700" },
  calendarGrid: { flexDirection: "row", flexWrap: "wrap" },
  weekday: { width: "14.2857%", textAlign: "center", color: mobileTheme.colors.textMuted, fontSize: 13, fontWeight: "600", paddingVertical: 7 },
  dayCell: { width: "14.2857%", height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  dayText: { color: mobileTheme.colors.text, fontSize: 15 },
  selectedDay: { backgroundColor: mobileTheme.colors.primaryStrong },
  selectedDayText: { color: mobileTheme.colors.onPrimary, fontWeight: "700" },
  disabledDayText: { color: mobileTheme.colors.textMuted },
  doneButton: { alignSelf: "flex-end", paddingHorizontal: 12, paddingVertical: 8 },
  doneText: { color: mobileTheme.colors.primaryStrong, fontWeight: "700" },
});
