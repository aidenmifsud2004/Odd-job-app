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
  // Job photos for demo jobs and the default picture for jobs posted without photos
  // (original illustrations made for Odd Job — no third-party licences involved).
  'demo://stock/assembly-flatpack': require('../../../assets/stock/assembly-flatpack.jpg'),
  'demo://stock/assembly-wardrobe': require('../../../assets/stock/assembly-wardrobe.jpg'),
  'demo://stock/creative-design': require('../../../assets/stock/creative-design.jpg'),
  'demo://stock/creative-easel': require('../../../assets/stock/creative-easel.jpg'),
  'demo://stock/digital-phone': require('../../../assets/stock/digital-phone.jpg'),
  'demo://stock/digital-spreadsheet': require('../../../assets/stock/digital-spreadsheet.jpg'),
  'demo://stock/errands-groceries': require('../../../assets/stock/errands-groceries.jpg'),
  'demo://stock/errands-parcel': require('../../../assets/stock/errands-parcel.jpg'),
  'demo://stock/events-party': require('../../../assets/stock/events-party.jpg'),
  'demo://stock/events-table': require('../../../assets/stock/events-table.jpg'),
  'demo://stock/gaming-controller': require('../../../assets/stock/gaming-controller.jpg'),
  'demo://stock/gaming-pc': require('../../../assets/stock/gaming-pc.jpg'),
  'demo://stock/gardening-hedge': require('../../../assets/stock/gardening-hedge.jpg'),
  'demo://stock/gardening-pots': require('../../../assets/stock/gardening-pots.jpg'),
  'demo://stock/moving-boxes': require('../../../assets/stock/moving-boxes.jpg'),
  'demo://stock/moving-van': require('../../../assets/stock/moving-van.jpg'),
  'demo://stock/organisation-garage': require('../../../assets/stock/organisation-garage.jpg'),
  'demo://stock/organisation-shelves': require('../../../assets/stock/organisation-shelves.jpg'),
  'demo://stock/other-door': require('../../../assets/stock/other-door.jpg'),
  'demo://stock/other-toolbox': require('../../../assets/stock/other-toolbox.jpg'),
  'demo://stock/photography-camera': require('../../../assets/stock/photography-camera.jpg'),
  'demo://stock/photography-shoot': require('../../../assets/stock/photography-shoot.jpg'),
  'demo://stock/technology-laptop': require('../../../assets/stock/technology-laptop.jpg'),
  'demo://stock/technology-tv': require('../../../assets/stock/technology-tv.jpg'),
};

export function SmartImage({ uri, style, label }: { uri: string; style?: StyleProp<ImageStyle>; label?: string }) {
  const source = DEMO_IMAGES[uri] ?? { uri };
  return <Image source={source} style={[{ backgroundColor: colors.primarySoft }, style]} resizeMode="cover" accessibilityLabel={label} />;
}
