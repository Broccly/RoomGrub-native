import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import ActionButton from './ActionButton';
import { colors } from '../theme/colors';

// Matches the backend's limit (1–50 characters after trimming).
const MAX_ROOM_NAME_LENGTH = 50;

type RoomNameSheetProps = {
  visible: boolean;
  title: string;
  hint: string;
  submitLabel: string;
  loading?: boolean;
  // The trimmed name; empty when the field was left blank.
  onSubmit: (name: string) => void;
  onClose: () => void;
};

export default function RoomNameSheet({
  visible,
  title,
  hint,
  submitLabel,
  loading = false,
  onSubmit,
  onClose,
}: RoomNameSheetProps) {
  const [name, setName] = useState('');

  // Start empty each time the sheet opens.
  useEffect(() => {
    if (visible) setName('');
  }, [visible]);

  const submit = () => onSubmit(name.trim());

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.content}>
          <Text style={styles.title}>{title}</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Flat 302"
            placeholderTextColor={colors.textMuted}
            maxLength={MAX_ROOM_NAME_LENGTH}
            autoFocus
            autoCapitalize="words"
            returnKeyType="done"
            onSubmitEditing={submit}
            editable={!loading}
            accessibilityLabel="Room name"
          />
          <Text style={styles.hint}>{hint}</Text>

          <ActionButton style={styles.submitButton} onPress={submit} loading={loading}>
            <Text style={styles.submitText}>{submitLabel}</Text>
          </ActionButton>
          <TouchableOpacity style={styles.cancelButton} onPress={onClose}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  content: { backgroundColor: colors.cardBg, borderRadius: 16, padding: 24 },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 16, color: colors.textPrimary },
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
  submitButton: {
    backgroundColor: colors.brand,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 20,
  },
  submitText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  cancelButton: {
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  cancelText: { color: '#666', fontSize: 15 },
});
