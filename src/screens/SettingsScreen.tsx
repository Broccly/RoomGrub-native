import React, { useState } from 'react';
import {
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
import ActionButton from '../components/ActionButton';
import RoomNameSheet from '../components/RoomNameSheet';
import useUserRole from '../hooks/useUserRole';
import { useRoomContext } from '../context/RoomContext';
import { api } from '../services/api';
import { queryKeys } from '../services/queryClient';
import { colors } from '../theme/colors';
import { showAlert } from '../utils/alert';
import { RoomListItem } from '../types/api';

export default function SettingsScreen({ navigation, route }: any) {
  const { logout } = useAuth();
  const { role } = useUserRole();
  const { setRoomId } = useRoomContext();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const room_id = Number(route.params?.room_id);
  const [renameSheetOpen, setRenameSheetOpen] = useState(false);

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
      <Text style={styles.heading}>Room Settings</Text>

      {role === 'Admin' && (
        <View style={styles.card}>
          <TouchableOpacity style={styles.settingRow} onPress={() => setRenameSheetOpen(true)}>
            <Ionicons name="pencil-outline" size={22} color="#9333ea" />
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Room name</Text>
              <Text style={styles.settingHint} numberOfLines={1}>
                {roomName || 'Not set. Tap to add one'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#999" />
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.card}>
        <TouchableOpacity
          style={styles.settingRow}
          onPress={() => navigation.navigate('ContactSupport')}
        >
          <Ionicons name="headset-outline" size={22} color="#9333ea" />
          <View style={styles.settingInfo}>
            <Text style={styles.settingLabel}>Contact Support</Text>
            <Text style={styles.settingHint}>Get in touch with us</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#999" />
        </TouchableOpacity>

        <View style={styles.divider} />

        <TouchableOpacity
          style={styles.settingRow}
          onPress={() => navigation.navigate('PrivacyPolicy')}
        >
          <Ionicons name="shield-checkmark-outline" size={22} color="#9333ea" />
          <View style={styles.settingInfo}>
            <Text style={styles.settingLabel}>Privacy</Text>
            <Text style={styles.settingHint}>Read our privacy policy</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#999" />
        </TouchableOpacity>
      </View>

      <ActionButton style={styles.signOutButton} onPress={logout} indicatorColor="#ef4444">
        <Ionicons name="log-out-outline" size={20} color="#ef4444" />
        <Text style={styles.signOutText}>Sign Out</Text>
      </ActionButton>

      {role === 'Admin' && (
        <View style={styles.dangerZone}>
          <Text style={styles.dangerZoneTitle}>Danger Zone</Text>
          <ActionButton
            style={styles.deleteRoomButton}
            onPress={handleDeleteRoom}
            loading={deleting}
          >
            <Ionicons name="trash-outline" size={20} color="#fff" />
            <Text style={styles.deleteRoomText}>Delete Room</Text>
          </ActionButton>
        </View>
      )}

      {role && role !== 'Admin' && (
        <ActionButton
          style={styles.exitRoomButton}
          onPress={handleExitRoom}
          loading={deleting}
          indicatorColor="#ef4444"
        >
          <Ionicons name="exit-outline" size={20} color="#ef4444" />
          <Text style={styles.exitRoomText}>Exit Room</Text>
        </ActionButton>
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#faf5ff', padding: 16 },
  heading: {
    fontSize: 24,
    fontWeight: '700',
    color: '#333',
    textAlign: 'center',
    marginBottom: 24,
    marginTop: 8,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    overflow: 'hidden',
    elevation: 1,
    marginBottom: 24,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 14,
  },
  settingInfo: { flex: 1 },
  settingLabel: { fontSize: 16, fontWeight: '500', color: '#333' },
  settingHint: { fontSize: 13, color: '#888', marginTop: 2 },
  divider: { height: 1, backgroundColor: '#f0f0f0' },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fef2f2',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  signOutText: { color: '#ef4444', fontSize: 16, fontWeight: '600' },
  dangerZone: { marginTop: 32 },
  dangerZoneTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#b91c1c',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  deleteRoomButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  deleteRoomText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  exitRoomButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fef2f2',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
    marginTop: 16,
  },
  exitRoomText: { color: '#ef4444', fontSize: 16, fontWeight: '600' },
});
