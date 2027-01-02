import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { loadAvatarUrl } from '../lib/avatar-url';
import { initials } from '../lib/design';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { canPush, disablePush, enablePush, isPushOn } from '../lib/push';
import CoursesScreen from './CoursesScreen';
import DashboardScreen from './DashboardScreen';
import DocumentsScreen from './DocumentsScreen';
import GroupsScreen from './GroupsScreen';
import NotificationsScreen from './NotificationsScreen';
import PlanScreen from './PlanScreen';
import ProfileScreen from './ProfileScreen';
import UpcomingScreen from './UpcomingScreen';

type Tab = 'dashboard' | 'upcoming' | 'courses' | 'plan' | 'documents' | 'groups' | 'notifications' | 'profile';

const NAV: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'courses', label: 'Courses' },
  { id: 'plan', label: 'Plan' },
  { id: 'documents', label: 'Lectures' },
  { id: 'groups', label: 'Groups' },
  { id: 'notifications', label: 'Alerts' },
];

export default function HomeScreen({ email }: { email: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  // Rail shows icons only; hovering (web/desktop) widens it to show the section names.
  const [expanded, setExpanded] = useState(false);
  const [hoverTab, setHoverTab] = useState<Tab | null>(null);
  // A side rail eats the page on a phone. Below 720px the same tabs sit in a bottom bar.
  const { width } = useWindowDimensions();
  const phone = width < 720;
  // Wide screens have room to keep the section names showing.
  const pinned = width >= 1100;
  const open = pinned || expanded;

  const refreshUnread = useCallback(async () => {
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('state', 'UNREAD');
    // Keep the last known count on failure; the 30 s poll retries.
    if (error) { console.warn('Unread count failed:', error.message); return; }
    setUnread(count ?? 0);
  }, []);

  const refreshName = useCallback(async () => {
    const { data, error } = await supabase.auth.getUser();
    // Keep the shown name on failure instead of falling back to the email.
    if (error) { console.warn('Name load failed:', error.message); return; }
    setName(data.user?.user_metadata?.name ?? '');
    setPhoto(await loadAvatarUrl().catch(() => null));
  }, []);

  useEffect(() => {
    refreshUnread();
    refreshName();
    const t = setInterval(refreshUnread, 30_000);
    return () => clearInterval(t);
  }, [refreshUnread, refreshName]);

  useEffect(() => {
    if (tab === 'dashboard' || tab === 'profile') refreshName();
  }, [tab, refreshName]);

  // #settings in the address opens the Profile settings tab, including after a refresh.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof location === 'undefined') return;
    const openSettings = () => { if (location.hash === '#settings') setTab('profile'); };
    openSettings();
    window.addEventListener('hashchange', openSettings);
    return () => window.removeEventListener('hashchange', openSettings);
  }, []);

  async function logOut() {
    // Before signing out: removing the phone needs the session. It never blocks logging out.
    await disablePush().catch(() => {});
    await supabase.auth.signOut();
  }

  return (
    <SafeAreaView style={[styles.container, phone && styles.containerPhone]}>
      {!phone && <View style={[styles.railSlot, pinned && styles.railSlotPinned]}>
      {/* pointerenter/leave do not fire when moving between children, unlike Pressable hover,
          which flickered open/closed over the nav buttons. Mouse only, so a tap never expands it. */}
      <View
        onPointerEnter={(e) => { if (e.nativeEvent.pointerType === 'mouse') setExpanded(true); }}
        onPointerLeave={(e) => { if (e.nativeEvent.pointerType === 'mouse') { setExpanded(false); setHoverTab(null); } }}
        style={[styles.rail, open && styles.railOpen]}
      >
        <Pressable accessibilityRole="button" accessibilityLabel="Dashboard" onPress={() => setTab('dashboard')} style={styles.brand}>
          <View style={styles.logo}><Flower /></View>
          {open && <Text style={styles.brandText}>Companion</Text>}
        </Pressable>
        <View accessibilityRole="tablist" style={styles.nav}>
          {NAV.map((item) => {
            const on = tab === item.id;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={item.id === 'notifications' && unread > 0 ? `${item.label}, ${unread} unread` : item.label}
                onPress={() => setTab(item.id)}
                onPointerEnter={() => setHoverTab(item.id)}
                onPointerLeave={() => setHoverTab((cur) => (cur === item.id ? null : cur))}
                style={[styles.navBtn, open && styles.navBtnOpen, !on && hoverTab === item.id && styles.navHover, on && styles.navOn]}
              >
                <View style={styles.navIcon}>
                  <NavIcon id={item.id} on={on} />
                  {item.id === 'notifications' && unread > 0 && <View style={styles.badge} />}
                </View>
                {open && (
                  <Text numberOfLines={1} style={[styles.navLabel, on && styles.navLabelOn]}>
                    {item.label}{item.id === 'notifications' && unread > 0 ? ` (${unread})` : ''}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Profile" onPress={() => setTab('profile')}
          style={[styles.brand, open && styles.navBtnOpen]}>
          <View style={styles.avatar}>
            {photo
              ? <Image source={{ uri: photo }} style={styles.avatarImage} accessibilityLabel="Profile photo" />
              : <Text style={styles.avatarText}>{initials(name, email)}</Text>}
          </View>
          {open && <Text numberOfLines={1} style={styles.navLabel}>Profile</Text>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Log out" onPress={logOut}
          style={[styles.brand, styles.logout, open && styles.navBtnOpen]}>
          <View style={styles.navIcon}><LogoutIcon color={c.side.muted} /></View>
          {open && <Text style={styles.navLabel}>Log out</Text>}
        </Pressable>
      </View>
      </View>}
      <View style={styles.main} role="main">
        {tab === 'dashboard' ? (
          <DashboardScreen name={name} email={email} onOpen={setTab} />
        ) : (
          <View style={[styles.page, phone && styles.pagePhone]}>
            {tab !== 'upcoming' && tab !== 'plan' && tab !== 'profile' && tab !== 'documents' && (
              <Text accessibilityRole="header" style={[styles.pageTitle, phone && styles.pageTitlePhone]}>
                {NAV.find((item) => item.id === tab)?.label ?? 'Profile'}
              </Text>
            )}
            {tab === 'profile' ? (
              <ScrollView style={styles.pageBody} contentContainerStyle={styles.profilePage}>
                <ProfileScreen email={email} onPhoto={refreshName} />
              </ScrollView>
            ) : (
            <View style={styles.pageBody}>
              {tab === 'upcoming' && <UpcomingScreen onOpenCourses={() => setTab('courses')} onOpenPlan={() => setTab('plan')} />}
              {tab === 'courses' && <CoursesScreen />}
              {tab === 'plan' && <PlanScreen />}
              {tab === 'documents' && <DocumentsScreen />}
              {tab === 'groups' && <GroupsScreen />}
              {tab === 'notifications' && <NotificationsScreen onChanged={refreshUnread} onOpen={setTab} />}
            </View>
            )}
          </View>
        )}
      </View>
      {phone && (
        <View accessibilityRole="tablist" style={styles.phoneBar}>
          {NAV.map((item) => {
            const on = tab === item.id;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={item.id === 'notifications' && unread > 0 ? `${item.label}, ${unread} unread` : item.label}
                onPress={() => setTab(item.id)}
                style={styles.phoneTab}
              >
                <View style={[styles.navIcon, on && styles.navOn]}>
                  <NavIcon id={item.id} on={on} />
                  {item.id === 'notifications' && unread > 0 && <View style={styles.badge} />}
                </View>
                <Text numberOfLines={1} style={[styles.phoneLabel, on && styles.phoneLabelOn]}>{item.label}</Text>
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === 'profile' }} accessibilityLabel="Profile"
            onPress={() => setTab('profile')} style={styles.phoneTab}>
            <View style={[styles.avatar, tab === 'profile' && styles.navOn]}>
              {photo
                ? <Image source={{ uri: photo }} style={styles.avatarImage} accessibilityLabel="Profile photo" />
                : <Text style={[styles.avatarText, tab === 'profile' && styles.avatarOn]}>{initials(name, email)}</Text>}
            </View>
            <Text numberOfLines={1} style={[styles.phoneLabel, tab === 'profile' && styles.phoneLabelOn]}>Profile</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

function LogoutIcon({ color }: { color: string }) {
  return (
    <View style={{ width: 18, height: 16, flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: 8, height: 16, borderWidth: 2, borderRightWidth: 0, borderColor: color, borderTopLeftRadius: 3, borderBottomLeftRadius: 3 }} />
      <View style={{ width: 7, height: 2, marginLeft: -2, backgroundColor: color }} />
      <View style={{ width: 6, height: 6, marginLeft: -4, borderTopWidth: 2, borderRightWidth: 2, borderColor: color, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

function NavIcon({ id, on }: { id: Tab; on: boolean }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const color = on ? c.side.onText : c.side.muted;
  if (id === 'dashboard') return <HomeIcon color={color} cut={on ? c.side.on : c.side.bg} />;
  if (id === 'upcoming') return <CalendarIcon color={color} />;
  if (id === 'courses') return <BookIcon color={color} />;
  if (id === 'plan') return <PlanIcon color={color} />;
  if (id === 'documents') return <DocIcon color={color} />;
  if (id === 'groups') return <PeopleIcon color={color} />;
  return <BellIcon color={color} />;
}

function HomeIcon({ color, cut }: { color: string; cut: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{
        width: 0, height: 0,
        borderLeftWidth: 8, borderRightWidth: 8, borderBottomWidth: 6,
        borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color,
      }} />
      <View style={{ width: 14, height: 9, backgroundColor: color, alignItems: 'center', justifyContent: 'flex-end' }}>
        <View style={{ width: 5, height: 6, backgroundColor: cut }} />
      </View>
    </View>
  );
}

function CalendarIcon({ color }: { color: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={{ width: 16, height: 16 }}>
      <View style={{ position: 'absolute', top: 0, left: 3, width: 2, height: 4, borderRadius: 1, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: 0, right: 3, width: 2, height: 4, borderRadius: 1, backgroundColor: color }} />
      <View style={{ marginTop: 2, flex: 1, borderWidth: 1.5, borderColor: color, borderRadius: 3, overflow: 'hidden' }}>
        <View style={{ height: 4, backgroundColor: color }} />
      </View>
    </View>
  );
}

function BookIcon({ color }: { color: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={{ width: 18, height: 14, flexDirection: 'row' }}>
      <View style={{ flex: 1, borderWidth: 1.5, borderColor: color, borderRightWidth: 0, borderTopLeftRadius: 2, borderBottomLeftRadius: 2 }} />
      <View style={{ width: 2, backgroundColor: color }} />
      <View style={{ flex: 1, borderWidth: 1.5, borderColor: color, borderLeftWidth: 0, borderTopRightRadius: 2, borderBottomRightRadius: 2 }} />
    </View>
  );
}

function PlanIcon({ color }: { color: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={{ width: 16, gap: 3 }}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <View style={{ width: 4, height: 4, borderRadius: 1, borderWidth: 1.5, borderColor: color }} />
          <View style={{ width: row === 2 ? 6 : 9, height: 2, borderRadius: 1, backgroundColor: color }} />
        </View>
      ))}
    </View>
  );
}

function DocIcon({ color }: { color: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={{ width: 13, height: 16, borderWidth: 1.5, borderColor: color, borderRadius: 2, paddingHorizontal: 2, paddingTop: 3, gap: 2 }}>
      <View style={{ height: 1.5, backgroundColor: color }} />
      <View style={{ height: 1.5, width: '70%', backgroundColor: color }} />
      <View style={{ height: 1.5, backgroundColor: color }} />
    </View>
  );
}

function PeopleIcon({ color }: { color: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
      <Person color={color} />
      <Person color={color} />
    </View>
  );
}

function Person({ color }: { color: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={{ alignItems: 'center', width: 9 }}>
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color }} />
      <View style={{ width: 8, height: 5, marginTop: 1, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: color }} />
    </View>
  );
}

function BellIcon({ color }: { color: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: color }} />
      <View style={{ width: 12, height: 8, marginTop: 1, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: color }} />
      <View style={{ width: 16, height: 2, borderRadius: 1, backgroundColor: color }} />
      <View style={{ width: 4, height: 2, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: color }} />
    </View>
  );
}

function Flower() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
      <View style={[styles.petal, { top: 0 }]} />
      <View style={[styles.petal, { bottom: 0 }]} />
      <View style={[styles.petal, { left: 0 }]} />
      <View style={[styles.petal, { right: 0 }]} />
      <View style={styles.petalCore} />
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', backgroundColor: c.cream },
  containerPhone: { flexDirection: 'column' },
  phoneBar: { backgroundColor: c.side.bg, flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 4 },
  phoneTab: { width: '25%', minHeight: 64, alignItems: 'center', justifyContent: 'center', paddingVertical: 4, gap: 2 },
  phoneLabel: { color: c.side.muted, fontSize: 11, fontWeight: '700' },
  phoneLabelOn: { color: c.side.text },
  avatarOn: { color: c.side.onText },
  pagePhone: { padding: 16 },
  pageTitlePhone: { fontSize: 22 },
  // Fixed-width slot keeps the page still; the rail floats over it when it widens.
  railSlot: { width: 96, zIndex: 10 },
  railSlotPinned: { width: 228 },
  logout: { marginTop: 8 },
  rail: {
    position: 'absolute',
    top: 12,
    bottom: 12,
    left: 12,
    width: 84,
    backgroundColor: c.side.bg,
    borderRadius: 28,
    alignItems: 'center',
    paddingVertical: 16,
    boxShadow: '0 8px 24px rgba(28, 25, 21, 0.05)',
  },
  railOpen: { width: 216, alignItems: 'stretch', paddingHorizontal: 12, boxShadow: '0 12px 32px rgba(28, 25, 21, 0.14)' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandText: { fontWeight: '800', fontSize: 18, color: c.side.text },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: c.side.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  petal: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: c.side.bg },
  petalCore: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.side.text },
  nav: { flex: 1, justifyContent: 'center', gap: 8 },
  navBtn: { width: 44, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center' },
  navBtnOpen: { width: '100%' },
  navIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  navHover: { borderWidth: 1, borderColor: c.side.muted },
  navOn: { backgroundColor: c.side.on },
  navLabel: { color: c.side.text, fontWeight: '600', fontSize: 15, paddingRight: 12, flexShrink: 1 },
  navLabelOn: { color: c.side.onText, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.coral,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.photo,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarText: { color: c.ink, fontWeight: '700', fontSize: 13 },
  avatarImage: { width: 44, height: 44 },
  main: { flex: 1 },
  page: { flex: 1, padding: 22, gap: 12 },
  pageTitle: { fontSize: 28, fontWeight: '800', color: c.ink },
  pageBody: { flex: 1 },
  profilePage: { paddingBottom: 28 },
  });
}
