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
  // Defaults suit a room name; the guest sign-up asks for a person's name.
  placeholder?: string;
  inputLabel?: string;
  // Filled into the field each time the sheet opens.
  initialName?: string | null;
  // When set, Submit stays disabled until the name has a non-space character.
  required?: boolean;
  loading?: boolean;
  // The trimmed name; empty only when the name isn't required.
  onSubmit: (name: string) => void;
  onClose: () => void;
};

export default function RoomNameSheet({
  visible,
  title,
  hint,
  submitLabel,
  placeholder = 'e.g. Flat 302',
  inputLabel = 'Room name',
  initialName,
  required = false,
  loading = false,
  onSubmit,
  onClose,
}: RoomNameSheetProps) {
  const [name, setName] = useState('');

  // Only on opening: a refetch that changes initialName mustn't wipe what's being typed.
  useEffect(() => {
    if (visible) setName(initialName ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const trimmed = name.trim();
  const canSubmit = !required || trimmed.length > 0;
  const submit = () => {
    if (canSubmit) onSubmit(trimmed);
  };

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
            placeholder={placeholder}
            placeholderTextColor={colors.textMuted}
            maxLength={MAX_ROOM_NAME_LENGTH}
            autoFocus
            autoCapitalize="words"
            returnKeyType="done"
            onSubmitEditing={submit}
            editable={!loading}
            accessibilityLabel={inputLabel}
          />
          <Text style={styles.hint}>{hint}</Text>

          <ActionButton
            style={[styles.submitButton, !canSubmit && styles.submitDisabled]}
            onPress={submit}
            loading={loading}
            disabled={!canSubmit}
          >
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
  submitDisabled: { opacity: 0.5 },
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
