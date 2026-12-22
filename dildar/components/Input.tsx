import React, { forwardRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { colors, fonts, radius, space } from '@/lib/theme';
import { Txt } from './Txt';

type Props = TextInputProps & { label?: string; error?: string | null };

export const Input = forwardRef<React.ComponentRef<typeof TextInput>, Props>(function Input({ label, error, style, onFocus, onBlur, editable, ...rest }, ref) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      {label ? <Txt variant="small" muted>{label}</Txt> : null}
      <TextInput
        ref={ref}
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.rose}
        keyboardAppearance="dark"
        accessibilityLabel={label}
        accessibilityState={{ disabled: editable === false }}
        editable={editable}
        {...rest}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        style={[styles.input, focused && styles.inputFocus, !!error && styles.inputError, editable === false && styles.inputDisabled, style]}
      />
      {error ? <Txt variant="small" color={colors.danger} accessibilityRole="alert">{error}</Txt> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  input: {
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    minHeight: 52,
    writingDirection: 'auto',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none', transitionProperty: 'border-color, background-color, box-shadow', transitionDuration: '160ms' } as object) : {}),
  },
  inputFocus: {
    borderColor: colors.focus,
    backgroundColor: colors.surfaceStrong,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 0 0 3px rgba(255,111,139,0.22)' } as object) : {}),
  },
  inputError: { borderColor: colors.danger },
  inputDisabled: { opacity: 0.55 },
});
