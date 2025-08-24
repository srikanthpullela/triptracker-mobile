import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, TouchableWithoutFeedback, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  height?: number; // desired content height; sheet will not exceed 90% of screen
  children: React.ReactNode;
  backdropOpacity?: number;
  testID?: string;
  bottomOffset?: number; // visual gap from bottom of screen
}

export default function BottomSheet({ visible, onClose, height = 360, children, backdropOpacity = 0.5, testID, bottomOffset = 16 }: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(1000)).current;
  const backdrop = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    if (visible) {
      if (!mounted) setMounted(true);
      Animated.parallel([
        Animated.timing(backdrop, { toValue: 1, duration: 200, useNativeDriver: true, easing: Easing.out(Easing.quad) }),
        Animated.timing(translateY, { toValue: 0, duration: 260, useNativeDriver: true, easing: Easing.out(Easing.cubic) }),
      ]).start();
    } else {
      if (mounted) {
        Animated.parallel([
          Animated.timing(backdrop, { toValue: 0, duration: 200, useNativeDriver: true, easing: Easing.in(Easing.quad) }),
          Animated.timing(translateY, { toValue: height + 60, duration: 220, useNativeDriver: true, easing: Easing.in(Easing.cubic) }),
        ]).start(() => {
          hideTimer = setTimeout(() => setMounted(false), 0);
        });
      }
    }
    return () => { if (hideTimer) clearTimeout(hideTimer); };
  }, [visible, height, backdrop, translateY, mounted]);

  const panY = useRef(new Animated.Value(0)).current;
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => Math.abs(gestureState.dy) > 6,
      onPanResponderMove: Animated.event([null, { dy: panY }], { useNativeDriver: false }),
      onPanResponderRelease: (_, { dy, vy }) => {
        const shouldClose = dy > 80 || vy > 0.75;
        Animated.timing(panY, { toValue: 0, duration: 150, useNativeDriver: true }).start();
        if (shouldClose) onClose();
      },
    })
  ).current;

  if (!mounted) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <TouchableWithoutFeedback onPress={onClose}>
        <Animated.View
          testID={testID ? `${testID}-backdrop` : undefined}
          style={[styles.backdrop, { opacity: backdrop.interpolate({ inputRange: [0, 1], outputRange: [0, backdropOpacity] }) }]} />
      </TouchableWithoutFeedback>
    <Animated.View
        testID={testID}
        style={[
          styles.sheet,
      { paddingBottom: insets.bottom + 16, bottom: bottomOffset, transform: [{ translateY: Animated.add(translateY, panY) }] },
        ]}
        {...panResponder.panHandlers}
      >
        <View style={styles.handleContainer}>
          <View style={styles.handle} />
        </View>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#1f1f1f',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  handleContainer: {
    paddingTop: 6,
    paddingBottom: 8,
    alignItems: 'center',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#3b3b3b',
  },
});
