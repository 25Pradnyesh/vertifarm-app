import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Platform,
  ImageBackground,
} from 'react-native';
import { useRouter } from 'expo-router';
import { goBack } from '../../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Button } from '../../components/ui/Button';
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

  return (
    <ScreenContainer scroll={true} padding={true}>
      {/* Header */}
      <View style={styles.headerRow}>
        <IconButton icon="arrow-back" onPress={() => goBack('/splash')} accessibilityLabel="Go back" />
        <View style={styles.brandPill}>
          <View style={styles.logoDisc}>
            <Ionicons name="leaf" size={14} color={colors.onLime} />
          </View>
          <Text style={styles.brandText}>VertiFarm</Text>
        </View>
      </View>

      {/* Photo banner */}
      <ImageBackground
        source={{ uri: 'https://images.unsplash.com/photo-1530836369250-ef72a3f5cda8?w=900' }}
        style={styles.banner}
        imageStyle={styles.bannerImage}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
      >
        <View style={styles.bannerChip}>
          <View style={styles.bannerDot} />
          <Text style={styles.bannerChipText}>Greenhouse 1 · live</Text>
        </View>
      </ImageBackground>

      {/* Title */}
      <Text style={styles.title}>Welcome back</Text>
      <Text style={styles.subtitle}>Sign in to your VertiFarm account</Text>

      {/* Error Message Box */}
      {errorMessage ? (
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle-outline" size={18} color={colors.status.critical.primary} />
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}

      {/* Email Input */}
      <View style={styles.inputContainer}>
        <View style={styles.inputWrapper}>
          <Ionicons name="mail-outline" size={20} color={colors.textSecondary} />
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor={colors.textMuted}
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              if (errorMessage) setErrorMessage(null);
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      </View>

      {/* Password Input */}
      <View style={styles.inputContainer}>
        <View style={styles.inputWrapper}>
          <Ionicons name="lock-closed-outline" size={20} color={colors.textSecondary} />
          <TextInput
            style={styles.input}
            placeholder="Password"
            placeholderTextColor={colors.textMuted}
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              if (errorMessage) setErrorMessage(null);
            }}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            onPress={() => setShowPassword(!showPassword)}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
          >
            <Ionicons
              name={showPassword ? 'eye-outline' : 'eye-off-outline'}
              size={20}
              color={colors.textSecondary}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Forgot Password */}
      <TouchableOpacity style={styles.forgotPassword}>
        <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
      </TouchableOpacity>

      {/* Login Button */}
      <Button
        title="Log in"
        onPress={handleLogin}
        variant="primary"
        fullWidth
        loading={isEmailLoading}
        disabled={isGoogleLoading || isEmailLoading}
      />

      {/* Divider */}
      <View style={styles.dividerContainer}>
        <View style={styles.divider} />
        <Text style={styles.dividerText}>or continue with</Text>
        <View style={styles.divider} />
      </View>

      {/* Social Login */}
      <View style={styles.socialContainer}>
        <TouchableOpacity
          style={[
            styles.socialButton,
            (!isGoogleConfigured || isGoogleLoading) && styles.socialButtonDisabled,
          ]}
          onPress={handleGoogleSignIn}
          disabled={!isGoogleConfigured || isGoogleLoading || isEmailLoading}
          activeOpacity={0.7}
        >
          {isGoogleLoading ? (
            <ActivityIndicator size="small" color={colors.textPrimary} />
          ) : (
            <>
              <Ionicons
                name="logo-google"
                size={20}
                color={isGoogleConfigured ? colors.textPrimary : colors.textMuted}
              />
              <Text
                style={[
                  styles.socialButtonText,
                  !isGoogleConfigured && styles.socialButtonTextDisabled,
                ]}
              >
                Google
              </Text>
            </>
          )}
        </TouchableOpacity>
        <TouchableOpacity style={styles.socialButton} activeOpacity={0.7}>
          <Ionicons name="call-outline" size={20} color={colors.textPrimary} />
          <Text style={styles.socialButtonText}>Phone</Text>
        </TouchableOpacity>
      </View>

      {/* OAuth Configuration Notice if credentials are not configured */}
      {!isGoogleConfigured && (
        <View style={styles.oauthNoticeContainer}>
          <Ionicons name="information-circle-outline" size={16} color={colors.textSecondary} />
          <Text style={styles.oauthNoticeText}>
            Google Sign-In requires OAuth credentials. Copy .env.example to .env and add your Google Cloud Client ID. See .env.example for step-by-step instructions.
          </Text>
        </View>
      )}

      {/* Sign Up Link */}
      <View style={styles.signupContainer}>
        <Text style={styles.signupText}>Don't have an account? </Text>
        <TouchableOpacity onPress={() => router.push('/(auth)/signup')}>
          <Text style={styles.signupLink}>Sign Up</Text>
        </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.xs + 2,
    paddingRight: spacing.lg,
    height: spacing.iconButton,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  logoDisc: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  banner: {
    height: 168,
    borderRadius: radii.cardLarge,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    padding: spacing.lg,
    marginBottom: spacing.xxl,
    backgroundColor: colors.primary,
  },
  bannerImage: {
    borderRadius: radii.cardLarge,
  },
  bannerChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
  },
  bannerDot: {
    width: 7,
    height: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  bannerChipText: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semibold,
    color: colors.onLime,
  },
  title: {
    fontSize: typography.fontSize.screenTitle,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: typography.letterSpacing.tight,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    marginBottom: spacing.xxl,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.status.critical.background,
    borderRadius: radii.input,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  errorText: {
    fontSize: typography.fontSize.label,
    color: colors.status.critical.text,
    flex: 1,
  },
  inputContainer: {
    marginBottom: spacing.md,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.input,
    paddingHorizontal: spacing.lg,
    minHeight: 56,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: {
    flex: 1,
    marginLeft: spacing.md,
    paddingVertical: spacing.md,
    fontSize: typography.fontSize.input,
    color: colors.textPrimary,
  },
  forgotPassword: {
    alignSelf: 'flex-end',
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
  },
  forgotPasswordText: {
    fontSize: typography.fontSize.label,
    color: colors.primaryLight,
    fontWeight: typography.fontWeight.semibold,
  },
  dividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: spacing.xl,
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: colors.divider,
  },
  dividerText: {
    marginHorizontal: spacing.md,
    fontSize: typography.fontSize.caption,
    color: colors.textMuted,
  },
  socialContainer: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  socialButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
    minHeight: 52,
  },
  socialButtonDisabled: {
    opacity: 0.5,
  },
  socialButtonText: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
  },
  socialButtonTextDisabled: {
    color: colors.textMuted,
  },
  oauthNoticeContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radii.input,
    padding: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  oauthNoticeText: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
    flex: 1,
    lineHeight: typography.fontSize.caption * typography.lineHeight.relaxed,
  },
  signupContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.xxl,
  },
  signupText: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
  },
  signupLink: {
    fontSize: typography.fontSize.body,
    color: colors.textPrimary,
    fontWeight: typography.fontWeight.bold,
    textDecorationLine: 'underline',
  },
});
