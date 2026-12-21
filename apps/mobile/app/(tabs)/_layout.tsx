import { Tabs } from "expo-router";
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandHeader } from "../../components/BrandHeader";
import { Ionicons } from "../../components/Ionicons";
import { mobileTheme } from "../../lib/theme";

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      initialRouteName="index"
      screenOptions={{
        header: () => <BrandHeader />,
        tabBarActiveTintColor: mobileTheme.colors.primary,
        tabBarInactiveTintColor: mobileTheme.colors.textMuted,
        tabBarStyle: [styles.bar, { paddingBottom: Math.max(insets.bottom, 8), height: 62 + Math.max(insets.bottom, 8) }],
        tabBarItemStyle: styles.item,
        tabBarLabel: ({ focused, children }) => (
          <Text style={[styles.label, focused && styles.activeLabel]}>{children}</Text>
        ),
        tabBarButton: ({ children, onLongPress, onPress, style, testID, "aria-label": accessibilityLabel, "aria-selected": selected }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ selected }}
            onLongPress={onLongPress}
            onPress={onPress}
            testID={testID}
            style={[
              style as StyleProp<ViewStyle>,
              styles.button,
              selected && styles.activeButton,
            ]}
          >
            {children}
          </Pressable>
        ),
      }}
    >
      <Tabs.Screen name="plan-tab" options={{ title: "Plan", tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "navigate" : "navigate-outline"} size={24} color={color} /> }} />
      <Tabs.Screen name="saved" options={{ title: "My trips", tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "airplane" : "airplane-outline"} size={24} color={color} /> }} />
      <Tabs.Screen name="index" options={{ title: "Explore", tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "compass" : "compass-outline"} size={24} color={color} /> }} />
      <Tabs.Screen name="guides" options={{ title: "Guides", tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "book" : "book-outline"} size={24} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ href: null, title: "Profile" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: mobileTheme.colors.surface, borderTopWidth: 0, paddingTop: 6, borderTopLeftRadius: 24, borderTopRightRadius: 24, elevation: 8, shadowColor: mobileTheme.colors.primary, shadowOpacity: 0.08, shadowRadius: 12 },
  item: { borderRadius: 16, marginHorizontal: 3, paddingVertical: 4 },
  button: { borderRadius: 16, overflow: "hidden" },
  activeButton: { backgroundColor: "#e0f2fe" },
  label: { fontSize: 11, fontWeight: "600", color: mobileTheme.colors.textMuted },
  activeLabel: { color: mobileTheme.colors.primary, fontWeight: "700" },
});
