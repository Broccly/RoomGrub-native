import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Avatar from '../components/Avatar';
import ActionButton from '../components/ActionButton';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { queryKeys } from '../services/queryClient';
import { colors } from '../theme/colors';
import { showAlert } from '../utils/alert';

// Matches the backend's limit (1–50 characters after trimming).
const MAX_NAME_LENGTH = 50;

export default function ProfileScreen({ navigation }: any) {
  const { user, updateUser } = useAuth();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  // null until the user types, so the field follows the saved name until then.
  const [draft, setDraft] = useState<string | null>(null);

  // The name may have been changed on another device; the stored copy only updates at login.
  const meQuery = useQuery({ queryKey: queryKeys.me, queryFn: api.getMe });
  const me = meQuery.data;
  useEffect(() => {
    if (me && user && (me.name !== user.name || me.profile !== user.profile)) {
      updateUser({ name: me.name, profile: me.profile });
    }
  }, [me, user, updateUser]);

  const saveMutation = useMutation({
    mutationFn: (name: string) => api.updateMe(name),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.me, updated);
      await updateUser({ name: updated.name, profile: updated.profile });
      // Member lists, splits and room cards show this name too.
      queryClient.invalidateQueries({ queryKey: ['room'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.rooms });
      navigation.goBack();
    },
    onError: (error) => {
      showAlert('Error', error instanceof Error ? error.message : 'Failed to save your name');
    },
  });

  const savedName = user?.name ?? '';
  const name = draft ?? savedName;
  const trimmed = name.trim();
  const canSave = trimmed.length > 0 && trimmed !== savedName;
  const save = () => {
    if (canSave) saveMutation.mutate(trimmed);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.avatarWrap}>
        <Avatar
          uri={user?.profile}
          label={trimmed || user?.email || '?'}
          size={96}
          backgroundColor={colors.purpleAvatar}
          borderWidth={2}
          borderColor={colors.purpleAvatarBorder}
          textColor={colors.brand}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setDraft}
          placeholder="Your name"
          placeholderTextColor={colors.textMuted}
          maxLength={MAX_NAME_LENGTH}
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={save}
          editable={!saveMutation.isPending}
          accessibilityLabel="Name"
        />
        <Text style={styles.hint}>This is how your roommates see you.</Text>

        {user?.email ? (
          <>
            <Text style={[styles.label, styles.labelSpaced]}>Email</Text>
            <Text style={styles.readOnly}>{user.email}</Text>
          </>
        ) : null}
      </View>

      <ActionButton
        style={[styles.saveButton, !canSave && styles.saveDisabled]}
        onPress={save}
        loading={saveMutation.isPending}
        disabled={!canSave}
      >
        <Text style={styles.saveText}>Save</Text>
      </ActionButton>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16 },
  avatarWrap: { alignItems: 'center', marginTop: 8, marginBottom: 24 },
  card: { backgroundColor: colors.cardBg, borderRadius: 12, padding: 16, elevation: 1 },
  label: { fontSize: 13, fontWeight: '600', color: colors.textLight, marginBottom: 8 },
  labelSpaced: { marginTop: 20 },
  input: {
    borderWidth: 1,
    borderColor: colors.brandBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  hint: { fontSize: 13, color: colors.textLight, marginTop: 8 },
  readOnly: { fontSize: 16, color: colors.textSecondary },
  saveButton: {
    backgroundColor: colors.brand,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 24,
  },
  saveDisabled: { opacity: 0.5 },
  saveText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
