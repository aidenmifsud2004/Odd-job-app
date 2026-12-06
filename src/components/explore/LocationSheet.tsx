import * as Location from 'expo-location';
import { useState } from 'react';
import { View } from 'react-native';
import { findLocality, nearestLocality } from '../../domain/localities';
import { useExplore } from '../../state/ExploreStore';
import { spacing } from '../../theme/tokens';
import { Button, LocalityField, Notice, Sheet, Text } from '../ui';

/** Lets the user set where "closest" is measured from: one-off GPS fix or a chosen locality. Never tracks. */
export function LocationSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { origin, setOrigin } = useExplore();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const useGps = async () => {
    setMsg(null);
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setMsg('Location permission was not granted. You can choose a locality instead.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const near = nearestLocality(point);
      setOrigin({ label: `Near ${near.name}`, ...point, source: 'gps' });
      onClose();
    } catch {
      setMsg('We couldn’t get your location. Please choose a locality instead.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Sort by distance from">
      <View style={{ gap: spacing.lg }}>
        <Text variant="caption">We use your location once, only to sort nearby jobs. It is never tracked or stored.</Text>
        <Button title="Use my current location" icon="navigate-outline" variant="secondary" loading={busy} onPress={useGps} full />
        {msg ? <Notice tone="warning">{msg}</Notice> : null}
        <LocalityField
          label="Or choose a locality"
          value={origin?.source === 'locality' ? origin.label : null}
          onChange={(name) => {
            const l = findLocality(name);
            if (l) {
              setOrigin({ label: l.name, lat: l.lat, lng: l.lng, source: 'locality' });
              onClose();
            }
          }}
        />
      </View>
    </Sheet>
  );
}
