import { registerRootComponent } from 'expo';
import { Text, View } from 'react-native';

function App() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' }}>
      <Text style={{ color: '#fff', fontSize: 20 }}>Hello TripTracker!</Text>
    </View>
  );
}

export default registerRootComponent(App);
