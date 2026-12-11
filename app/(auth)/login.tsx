import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { goBack } from '../../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Button } from '../../components/ui/Button';
import { CustomText } from '../../components/ui/CustomText';
import { IconButton } from '../../components/ui/IconButton';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { authService } from '../../services/authService';

// Ensure pending auth sessions are completed upon redirect
WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isEmailLoading, setIsEmailLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [unavailableFeature, setUnavailableFeature] = useState<'Password reset' | 'Phone sign-in' | null>(null);

  // Warm up system browser on Android for smoother OAuth popup
  useEffect(() => {
    if (Platform.OS === 'android') {
      WebBrowser.warmUpAsync();
      return () => {
        WebBrowser.coolDownAsync();
      };
    }
  }, []);

  const googleClientIds = authService.getGoogleClientIds();
  const isGoogleConfigured = authService.isGoogleConfigured();

  // Configure Expo Google Auth Request Hook
  const [request, response, promptAsync] = Google.useAuthRequest({
    clientId: googleClientIds.clientId,
    webClientId: googleClientIds.webClientId,
    iosClientId: googleClientIds.iosClientId,
    androidClientId: googleClientIds.androidClientId,
    scopes: ['openid', 'profile', 'email'],
    selectAccount: true,
  });

  // Handle Google OAuth response lifecycle: success, cancellation, and error
  useEffect(() => {
    if (!response) return;

    // 1. Cancellation state: user dismissed or canceled dialog
    if (response.type === 'cancel' || response.type === 'dismiss') {
      setIsGoogleLoading(false);
      return;
    }

    // 2. Error state: provider or OAuth protocol error
    if (response.type === 'error') {
      setIsGoogleLoading(false);
      const msg =
        (response.error as any)?.message ||
        response.params?.error_description ||
        'Google sign-in was unsuccessful.';
      setErrorMessage(msg);
      return;
    }

    // 3. Success state: process tokens and sign user in
    if (response.type === 'success') {
      const accessToken = response.authentication?.accessToken || response.params?.access_token;
      const idToken = response.authentication?.idToken || response.params?.id_token;
      const authCode = response.params?.code;

      // If background code-to-token exchange is in flight, wait for fulfillment
      if (!accessToken && !idToken && authCode) {
        return;
      }

      const processLogin = async () => {
        try {
          setIsGoogleLoading(true);
          setErrorMessage(null);
          await authService.handleGoogleAuthResponse(response);
          router.replace('/(tabs)');
        } catch (err: any) {
          const msg = err.message || 'Failed to complete Google authentication.';
          setErrorMessage(msg);
        } finally {
          setIsGoogleLoading(false);
        }
      };

      processLogin();
    }
  }, [response, router]);

  // Redirect to dashboard if already authenticated
  useEffect(() => {
    if (authService.isAuthenticated()) {
      router.replace('/(tabs)');
    }
  }, [router]);

  const handleGoogleSignIn = async () => {
    setUnavailableFeature(null);
    setErrorMessage(null);

    // If Google OAuth credentials are not set up in .env yet, inform the user
    if (!isGoogleConfigured) {
      setErrorMessage(
        'Google OAuth is not configured. Add your Google Cloud OAuth Client ID to ' +
        'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in the .env file. ' +
        'See .env.example for setup instructions.'
      );
      return;
    }

    if (!request) {
      Alert.alert('Initializing', 'Google Sign-In is initializing. Please try again.');
      return;
    }

    try {
      setIsGoogleLoading(true);
      const res = await promptAsync();
      if (res.type === 'cancel' || res.type === 'dismiss') {
        setIsGoogleLoading(false);
      }
    } catch (err: any) {
      setIsGoogleLoading(false);
      setErrorMessage(err.message || 'Could not open Google sign-in window.');
    }
  };

  const handleLogin = async () => {
    setUnavailableFeature(null);
    setIsEmailLoading(true);
    setErrorMessage(null);
    try {
      await authService.loginWithEmail(email, password);
      router.replace('/(tabs)');
    } catch (err: any) {
      setErrorMessage(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setIsEmailLoading(false);
    }
  };

  const googleDisabled = !isGoogleConfigured || isGoogleLoading || isEmailLoading;

  const showUnavailable = (feature: 'Password reset' | 'Phone sign-in') => {
    if (Platform.OS === 'web') {
      setUnavailableFeature(feature);
    } else {
      Alert.alert('Not available yet', `${feature} is not available yet.`);
    }
  };

  const availabilityNotice = unavailableFeature && (
    <CustomText accessibilityRole="alert" color={colors.textSecondary} style={styles.notice}>
      {unavailableFeature} is not available yet.
    </CustomText>
  );

  return (
    <ScreenContainer scroll={false} padding={false} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.viewport}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <IconButton
            icon="arrow-back"
            variant="lime"
            style={styles.back}
            onPress={() => goBack('/splash')}
            accessibilityLabel="Go back"
          />
          <View style={styles.form}>
            <View style={styles.heading}>
              <Ionicons name="leaf" size={spacing.brandMark} color={colors.primary} accessible={false} />
              <CustomText variant="title" weight="bold" accessibilityRole="header" style={styles.title}>
                Welcome Back
              </CustomText>
              <CustomText color={colors.textSecondary} style={styles.subtitle}>
                Sign in to your VertiFarm account
              </CustomText>
            </View>

            <View style={styles.field}>
              <Ionicons name="mail" size={spacing.iconSizeSmall} color={colors.textSecondary} />
              <TextInput
                style={styles.input}
                accessibilityLabel="Email"
                placeholder="Email"
                placeholderTextColor={colors.textMuted}
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  setErrorMessage(null);
                  setUnavailableFeature(null);
                }}
                keyboardType="email-address"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <View style={[styles.field, styles.passwordField]}>
              <Ionicons name="lock-closed" size={spacing.iconSizeSmall} color={colors.textSecondary} />
              <TextInput
                style={styles.input}
                accessibilityLabel="Password"
                placeholder="Password"
                placeholderTextColor={colors.textMuted}
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  setErrorMessage(null);
                  setUnavailableFeature(null);
                }}
                secureTextEntry={!showPassword}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.eye}
                onPress={() => setShowPassword((visible) => !visible)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={spacing.iconSizeSmall}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Forgot Password?"
              style={styles.forgot}
              onPress={() => showUnavailable('Password reset')}
            >
              <CustomText weight="semibold" color={colors.primary}>Forgot Password?</CustomText>
            </TouchableOpacity>
            {unavailableFeature === 'Password reset' && availabilityNotice}
            {errorMessage && (
              <View style={styles.error} accessibilityRole="alert">
                <Ionicons name="alert-circle-outline" size={spacing.iconSizeSmall} color={colors.status.critical.text} />
                <CustomText variant="label" color={colors.status.critical.text} style={styles.errorText}>
                  {errorMessage}
                </CustomText>
              </View>
            )}
            <Button
              title="Login"
              variant="dark"
              size="large"
              fullWidth
              style={styles.login}
              onPress={handleLogin}
              loading={isEmailLoading}
              disabled={isGoogleLoading || isEmailLoading}
            />

            <View style={styles.dividerRow}>
              <View style={styles.line} />
              <CustomText variant="label" color={colors.textSecondary}>or continue with</CustomText>
              <View style={styles.line} />
            </View>
            <View style={styles.socialRow}>
              <TouchableOpacity
                style={[styles.socialButton, googleDisabled && styles.disabled]}
                onPress={handleGoogleSignIn}
                disabled={googleDisabled}
                accessibilityRole="button"
                accessibilityLabel="Google"
                accessibilityHint={isGoogleConfigured ? 'Sign in with Google' : 'Google sign-in is not configured'}
                accessibilityState={{ disabled: googleDisabled, busy: isGoogleLoading }}
              >
                {isGoogleLoading ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <>
                    <Ionicons name="logo-google" size={spacing.iconSize} color={colors.primary} />
                    <CustomText variant="button" weight="bold">Google</CustomText>
                  </>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.socialButton}
                onPress={() => showUnavailable('Phone sign-in')}
                accessibilityRole="button"
                accessibilityLabel="Phone"
              >
                <Ionicons name="call" size={spacing.iconSize} color={colors.leafGreen} />
                <CustomText variant="button" weight="bold">Phone</CustomText>
              </TouchableOpacity>
            </View>
            {unavailableFeature === 'Phone sign-in' && availabilityNotice}
          </View>

          <View style={styles.footer}>
            <CustomText color={colors.textSecondary}>Don't have an account?</CustomText>
            <TouchableOpacity
              accessibilityRole="link"
              accessibilityLabel="Sign Up"
              onPress={() => router.push('/(auth)/signup')}
              style={styles.signup}
            >
              <CustomText weight="bold" color={colors.primary}>Sign Up</CustomText>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  viewport: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: spacing.formMaxWidth,
    alignSelf: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.lg,
  },
  back: {
    alignSelf: 'flex-start',
    backgroundColor: colors.leafGreenLight,
  },
  form: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.lg,
  },
  heading: {
    alignItems: 'center',
    marginBottom: spacing.xxxl,
  },
  title: {
    marginTop: spacing.md,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: spacing.sm,
    fontSize: typography.fontSize.navTitle,
    textAlign: 'center',
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: spacing.inputMinHeight,
    paddingHorizontal: spacing.inputPadding,
    borderRadius: radii.input,
    borderWidth: spacing.outlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.primaryMuted,
  },
  passwordField: {
    marginTop: spacing.md,
    paddingRight: spacing.xs,
  },
  input: {
    flex: 1,
    alignSelf: 'stretch',
    minWidth: 0,
    marginLeft: spacing.md,
    paddingVertical: spacing.md,
    fontSize: typography.fontSize.input,
    color: colors.textPrimary,
  },
  eye: {
    width: spacing.iconButton,
    minHeight: spacing.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  forgot: {
    alignSelf: 'flex-end',
    justifyContent: 'center',
    minHeight: spacing.iconButton,
  },
  notice: {
    paddingVertical: spacing.sm,
    textAlign: 'center',
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.input,
    backgroundColor: colors.status.critical.background,
  },
  errorText: {
    flex: 1,
  },
  login: {
    marginTop: spacing.sm,
    borderRadius: radii.input,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sectionGap,
    marginBottom: spacing.lg,
  },
  line: {
    flex: 1,
    height: spacing.outlineWidth,
    backgroundColor: colors.border,
  },
  socialRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  socialButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    borderRadius: radii.input,
    borderWidth: spacing.outlineWidth,
    borderColor: colors.borderDark,
  },
  disabled: {
    opacity: 0.5,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    columnGap: spacing.sm,
  },
  signup: {
    justifyContent: 'center',
    minHeight: spacing.iconButton,
  },
});
