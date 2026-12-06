import { Image, type ImageStyle, type StyleProp } from 'react-native';
import { colors } from '../../theme/tokens';

/** Bundled fictional demo images, referenced as demo://portfolio/<name>. */
const DEMO_IMAGES: Record<string, number> = {
  'demo://portfolio/wardrobe': require('../../../assets/demo/wardrobe.png'),
  'demo://portfolio/desk': require('../../../assets/demo/desk.png'),
  'demo://portfolio/menu': require('../../../assets/demo/menu.png'),
  'demo://portfolio/logo': require('../../../assets/demo/logo.png'),
  'demo://portfolio/pc': require('../../../assets/demo/pc.png'),
  'demo://portfolio/garden': require('../../../assets/demo/garden.png'),
  'demo://portfolio/product': require('../../../assets/demo/product.png'),
};

export function SmartImage({ uri, style, label }: { uri: string; style?: StyleProp<ImageStyle>; label?: string }) {
  const source = DEMO_IMAGES[uri] ?? { uri };
  return <Image source={source} style={[{ backgroundColor: colors.primarySoft }, style]} resizeMode="cover" accessibilityLabel={label} />;
}
