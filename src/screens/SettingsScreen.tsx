import React, { useState } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { useGoogleSignIn } from '../hooks/useGoogleSignIn';
import RoomNameSheet from '../components/RoomNameSheet';
import Avatar from '../components/Avatar';
import useUserRole from '../hooks/useUserRole';
import { useRoomContext } from '../context/RoomContext';
import { api } from '../services/api';
import { queryKeys } from '../services/queryClient';
import { colors } from '../theme/colors';
import { showAlert } from '../utils/alert';
import { RoomListItem } from '../types/api';

export default function SettingsScreen({ navigation, route }: any) {
  const { user, logout, linkGuest } = useAuth();
  const { role } = useUserRole();
  const { setRoomId } = useRoomContext();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  // Opened from inside a room (header avatar) or from the rooms list (no room_id). Checked on the
  // route, not RoomContext, which still holds the last room while on the rooms list.
  const inRoom = route.params?.room_id != null;
  const room_id = Number(route.params?.room_id);
  const [renameSheetOpen, setRenameSheetOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [linking, setLinking] = useState(false);

  // Guests never sign out: their session is their only credential. They can only
  // sign in with Google, which keeps their rooms and expenses (POST /auth/link).
  const isGuest = user?.type === 'guest';

  // logout() navigates to Login itself; the flag just shows a spinner and blocks a second tap.
  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSigningOut(false);
    }
  };

  const { signIn: signInWithGoogle, webSigningIn } = useGoogleSignIn(async (idToken) => {
    const linked = await linkGuest('google', idToken);
    // A merge gives the user a new id and may add rooms: refetch everything shown.
    queryClient.invalidateQueries();
    showAlert('Signed in', `Your rooms and expenses are now on ${linked.email}.`);
  }, "Couldn't sign in");

  // Native sign-in resolves here; the web popup reports through webSigningIn.
  const handleSignIn = async () => {
    setLinking(true);
    try {
      await signInWithGoogle();
    } finally {
      setLinking(false);
    }
  };

  // Same cache-only read as the header chip: no request of its own.
  const { data: roomName } = useQuery({
    queryKey: queryKeys.rooms,
    queryFn: api.listRooms,
    enabled: false,
    select: (rooms) => rooms.find((r) => r.id === room_id)?.name ?? null,
  });

  const renameMutation = useMutation({
    mutationFn: (name: string) => api.renameRoom(room_id, name),
    onSuccess: (room) => {
      setRenameSheetOpen(false);
      // Updates the header chip and the room card straight away; the refetch then confirms it.
      queryClient.setQueryData<RoomListItem[]>(queryKeys.rooms, (rooms) =>
        rooms?.map((r) => (r.id === room.id ? { ...r, name: room.name } : r)),
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.rooms });
    },
    onError: (error) => {
      showAlert('Error', error instanceof Error ? error.message : 'Failed to rename room');
    },
  });

  const exitRoomMutation = useMutation({
    mutationFn: () => api.exitRoom(room_id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.rooms });
      setRoomId(null);
      navigation.reset({ index: 0, routes: [{ name: 'RoomsList' }] });
    },
    onError: (error) => {
      showAlert('Error', error instanceof Error ? error.message : 'Failed to exit room');
    },
  });

  const deleteRoomMutation = useMutation({
    mutationFn: () => api.deleteRoom(room_id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.rooms });
      setRoomId(null);
      navigation.reset({ index: 0, routes: [{ name: 'RoomsList' }] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : 'Failed to delete room';
      if (message.toLowerCase().includes('unsettled')) {
        showAlert(
          'Unsettled Balances',
          'This room has unsettled balances. Please settle all balances before deleting the room.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Go to Splits',
              onPress: () => navigation.navigate('RoomHome', { room_id, screen: 'Splits' }),
            },
          ],
        );
      } else {
        showAlert('Error', message);
      }
    },
  });

  const deleting = exitRoomMutation.isPending || deleteRoomMutation.isPending;

  const handleExitRoom = () => {
    showAlert(
      'Exit Room',
      'Are you sure you want to exit this room? You will need to join a new room.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Exit', style: 'destructive', onPress: () => exitRoomMutation.mutate() },
      ],
    );
  };

  const handleDeleteRoom = () => {
    showAlert(
      'Delete Room',
      'Are you absolutely sure? This will permanently delete the room and all its data. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteRoomMutation.mutate() },
      ],
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
    >
      <View style={styles.profileHeader}>
        <Avatar
          uri={user?.profile}
          label={user?.name || user?.email || '?'}
          size={112}
          backgroundColor={colors.purpleAvatar}
          borderWidth={3}
          borderColor={colors.purpleAvatarBorder}
          textColor={colors.brand}
        />
        {user?.name ? (
          <Text style={styles.profileName} numberOfLines={1}>
            {user.name}
          </Text>
        ) : null}
        {user?.email ? (
          <Text style={[styles.profileEmail, !user.name && styles.profileEmailOnly]} numberOfLines={1}>
            {user.email}
          </Text>
        ) : isGuest ? (
          <Text style={styles.profileEmail}>Guest account</Text>
        ) : null}
      </View>

      <View style={styles.separator} />

      <SettingRow icon="person-outline" label="Edit profile" onPress={() => navigation.navigate('Profile')} />
      <SettingRow
        icon="headset-outline"
        label="Contact support"
        onPress={() => navigation.navigate('ContactSupport')}
      />
      <SettingRow
        icon="shield-checkmark-outline"
        label="Privacy"
        onPress={() => navigation.navigate('PrivacyPolicy')}
      />
      {isGuest ? (
        <SettingRow
          icon="log-in-outline"
          label="Sign in with Google"
          hint="Keep your rooms and expenses"
          color={colors.success}
          busy={linking || webSigningIn}
          onPress={handleSignIn}
        />
      ) : (
        <SettingRow icon="log-out-outline" label="Sign out" danger busy={signingOut} onPress={handleSignOut} />
      )}

      {inRoom && role ? <View style={styles.separator} /> : null}

      {inRoom && role === 'Admin' && (
        <>
          <SettingRow
            icon="pencil-outline"
            label="Rename room"
            hint={roomName || 'Not named yet'}
            onPress={() => setRenameSheetOpen(true)}
          />
          <SettingRow
            icon="trash-outline"
            label="Delete room"
            danger
            busy={deleting}
            onPress={handleDeleteRoom}
          />
        </>
      )}

      {inRoom && role && role !== 'Admin' && (
        <SettingRow icon="exit-outline" label="Exit room" danger busy={deleting} onPress={handleExitRoom} />
      )}

      <RoomNameSheet
        visible={renameSheetOpen}
        title="Rename room"
        hint="Everyone in the room will see the new name."
        submitLabel="Save"
        initialName={roomName}
        required
        loading={renameMutation.isPending}
        onSubmit={(name) => renameMutation.mutate(name)}
        onClose={() => setRenameSheetOpen(false)}
      />
    </ScrollView>
  );
}

function SettingRow({
  icon,
  label,
  hint,
  danger = false,
  color,
  busy = false,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  hint?: string;
  danger?: boolean;
  // Icon and label color; defaults to danger red or brand purple.
  color?: string;
  busy?: boolean;
  onPress: () => void;
}) {
  const tint = color ?? (danger ? colors.danger : colors.brand);
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
    >
      <Ionicons name={icon} size={22} color={tint} />
      <View style={styles.rowInfo}>
        <Text style={[styles.rowLabel, (danger || color) && { color: tint }]}>{label}</Text>
        {hint ? (
          <Text style={styles.rowHint} numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </View>
      {busy ? (
        <ActivityIndicator size="small" color={tint} />
      ) : (
        <Ionicons name="chevron-forward" size={18} color="#999" />
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 16 },
  profileHeader: { alignItems: 'center', paddingTop: 16, paddingBottom: 8 },
  profileName: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 14,
    maxWidth: '90%',
  },
  profileEmail: { fontSize: 14, color: colors.textLight, marginTop: 4, maxWidth: '90%' },
  // With no name above it, the email takes the name's spot below the avatar.
  profileEmailOnly: { marginTop: 14 },
  separator: { height: 1, backgroundColor: colors.brandBorder, marginVertical: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 4, gap: 14 },
  rowInfo: { flex: 1 },
  rowLabel: { fontSize: 16, fontWeight: '500', color: '#333' },
  rowHint: { fontSize: 13, color: '#888', marginTop: 2 },
});
