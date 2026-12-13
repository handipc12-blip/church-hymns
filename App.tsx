import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Image,
  Linking,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';

import { categories, hymnsDatabase } from './src/data/hymns';
import { getHymnAudio, hasHymnAudio } from './src/data/audioMap';
import { getSynaxariumForDate } from './src/data/synaxarium';
import { Asset } from 'expo-asset';
import { Hymn } from './src/types/hymn';

const PAGE_SIZE = 25;
const FAVORITES_KEY = '@church_hymns_favorites_v2';
const DARK_MODE_KEY = '@church_hymns_dark_mode_v2';
const COLLECTIONS_KEY = '@church_hymns_collections_v1';
const LAST_READ_HYMN_KEY = '@church_hymns_last_read_v1';

type Collection = {
  id: string;
  name: string;
  hymnIds: string[];
};

type EthiopicDate = {
  year: number;
  month: number;
  day: number;
  monthName: string;
  seasonNotice?: string;
};

const ETHIOPIC_MONTHS = [
  'መስከረም', 'ጥቅምት', 'ሕዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት',
  'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜ'
];

function getEthiopicDate(gDate = new Date()): EthiopicDate {
  const gYear = gDate.getFullYear();
  const gMonth = gDate.getMonth() + 1;
  const gDay = gDate.getDate();

  const isLeapYear = (gYear % 4 === 3);
  const newYearDay = isLeapYear ? 12 : 11;

  let ethYear = gYear - 8;
  if (gMonth < 9 || (gMonth === 9 && gDay < newYearDay)) {
    ethYear = gYear - 9;
  }

  const newYearDate = new Date(gYear, 8, newYearDay);
  let dayDiff = 0;

  if (gDate < newYearDate) {
    const prevNewYear = new Date(gYear - 1, 8, isLeapYear ? 12 : 11);
    dayDiff = Math.floor((gDate.getTime() - prevNewYear.getTime()) / (1000 * 60 * 60 * 24));
  } else {
    dayDiff = Math.floor((gDate.getTime() - newYearDate.getTime()) / (1000 * 60 * 60 * 24));
  }

  let ethMonth = Math.floor(dayDiff / 30) + 1;
  let ethDay = (dayDiff % 30) + 1;
  if (ethMonth > 13) {
    ethMonth = 13;
    ethDay = Math.min(ethDay, 6);
  }

  const monthName = ETHIOPIC_MONTHS[ethMonth - 1] || 'መስከረም';

  let seasonNotice = '';
  if (ethMonth === 1 && ethDay <= 5) seasonNotice = 'አዲስ ዓመት (እንቁጣጣሽ)';
  else if (ethMonth === 1 && ethDay === 17) seasonNotice = 'የበዓለ መስቀል በዓል';
  else if (ethMonth === 1 && ethDay >= 26) seasonNotice = 'ማኅሌተ ጽጌ (የጽጌ ወቅት)';
  else if (ethMonth === 2 && ethDay <= 5) seasonNotice = 'ማኅሌተ ጽጌ (የጽጌ ወቅት)';
  else if (ethMonth === 4 && ethDay === 29) seasonNotice = 'የገና በዓል (የጌታችን ልደት)';
  else if (ethMonth === 5 && ethDay === 11) seasonNotice = 'የበዓለ ጥምቀት በዓል';
  else if (ethMonth === 5 && ethDay === 12) seasonNotice = 'የቃና ዘገሊላ በዓል';
  else if (ethMonth === 9 && ethDay === 1) seasonNotice = 'የቅድስት ልደታ ለማርያም በዓል';
  else if (ethMonth === 9 && ethDay === 4) seasonNotice = 'የጌታችን የዕርገት በዓል';
  else if (ethMonth === 12 && ethDay === 13) seasonNotice = 'ደብረ ታቦር (ቡሄ)';
  else if (ethDay === 12) seasonNotice = 'የቅዱስ ሚካኤል ወርሃዊ በዓል';
  else if (ethDay === 19) seasonNotice = 'የቅዱስ ገብርኤል ወርሃዊ በዓል';
  else if (ethDay === 21) seasonNotice = 'የእመቤታችን ድንግል ማርያም ወርሃዊ በዓል';
  else if (ethDay === 23) seasonNotice = 'የቅዱስ ጊዮርጊስ ወርሃዊ በዓል';

  return { year: ethYear, month: ethMonth, day: ethDay, monthName, seasonNotice };
}

function getHymnForEthiopicDate(ethDate: EthiopicDate): { hymn: Hymn; index: number } {
  const { month, day } = ethDate;

  let categoryTarget = '';
  if (month === 1 && day <= 5) categoryTarget = 'ዓውደ ዓመት';
  else if (month === 1 && day >= 16 && day <= 18) categoryTarget = 'መስቀል';
  else if ((month === 1 && day >= 26) || (month === 2 && day <= 6)) categoryTarget = 'ጽጌ';
  else if (month === 4 && day >= 28 && day <= 29) categoryTarget = 'ልደት';
  else if (month === 5 && day === 11) categoryTarget = 'ጥምቀት';
  else if (month === 5 && day === 12) categoryTarget = 'ቃና ዘገሊላ';
  else if (month === 9 && day === 1) categoryTarget = 'ልደታ ማርያም';
  else if (month === 9 && day >= 3 && day <= 6) categoryTarget = 'ዕርገት';
  else if (day === 12) categoryTarget = 'ቅዱስ ሚካኤል';
  else if (day === 19) categoryTarget = 'ቅዱስ ገብርኤል';
  else if (day === 21) categoryTarget = 'ድንግል ማርያም';
  else if (day === 23) categoryTarget = 'ቅዱስ ጊዮርጊስ';

  if (categoryTarget) {
    const matchingHymns = hymnsDatabase.filter((h) => h.category === categoryTarget);
    if (matchingHymns.length > 0) {
      const matchIndex = (month * 31 + day) % matchingHymns.length;
      const foundHymn = matchingHymns[matchIndex];
      const globalIndex = hymnsDatabase.findIndex((h) => h.id === foundHymn.id);
      return { hymn: foundHymn, index: globalIndex !== -1 ? globalIndex : 0 };
    }
  }

  const ethDayOfYear = (month - 1) * 30 + day;
  const globalIndex = ethDayOfYear % hymnsDatabase.length;
  return { hymn: hymnsDatabase[globalIndex] || hymnsDatabase[0], index: globalIndex };
}

export default function App() {
  const mainScrollViewRef = useRef<any>(null);
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ሁሉም');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [selectedHymn, setSelectedHymn] = useState<Hymn | null>(null);
  const [lyricsFontSize, setLyricsFontSize] = useState<number>(17);
  const [readerThemeMode, setReaderThemeMode] = useState<'system' | 'sepia'>('system');
  const [fontStyleMode, setFontStyleMode] = useState<'standard' | 'geeuz'>('geeuz');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  const systemColorScheme = useColorScheme();
  const [displayLimit, setDisplayLimit] = useState<number>(PAGE_SIZE);

  // Show Directory View Toggle (Only show directory after clicking "ወደ መዝሙራቱ ማውጫ ግባ")
  const [showDirectory, setShowDirectory] = useState<boolean>(false);

  // Collections (Playlists) State
  const [collections, setCollections] = useState<Collection[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);

  // Collapsible Sub-Folder Accordion State
  const [openSubFolders, setOpenSubFolders] = useState<Record<string, boolean>>({});

  const toggleSubFolder = (folderName: string) => {
    setOpenSubFolders((prev) => ({ ...prev, [folderName]: !prev[folderName] }));
  };

  const getHymnSubCategory = (hymn: Hymn): string => {
    const cat = hymn.category;
    const text = `${hymn.title} ${hymn.description} ${hymn.verses.join(' ')}`;

    if (cat === 'የመስከረም ወር') {
      if (text.includes('ዓውደ') || text.includes('አዲስ ዓመት') || text.includes('እንቁጣጣሽ')) return '1. ርዕሰ ዓውደ ዓመት (አዲስ ዓመት)';
      if (text.includes('መስቀል') || text.includes('ደመራ')) return '2. በዓለ መስቀል (መስቀል)';
      if (text.includes('ጽጌ')) return '3. ማኅሌተ ጽጌ (የጽጌ ወቅት)';
      return '4. የመስከረም ወር መዝሙራት';
    }
    if (cat === 'የጥቅምት ወር') {
      if (text.includes('ጽጌ')) return '1. ማኅሌተ ጽጌ (የጽጌ ወቅት)';
      return '2. የጥቅምት ወር መዝሙራት';
    }
    if (cat === 'የኅዳር ወር') {
      if (text.includes('ጽዮን') || text.includes('ማርያም')) return '1. ሕዳር ጽዮን (እመቤታችን)';
      if (text.includes('ሚካኤል')) return '2. ቅዱስ ሚካኤል';
      return '3. የኅዳር ወር መዝሙራት';
    }
    if (cat === 'የታኅሣሥ ወር') {
      if (text.includes('ልደት') || text.includes('ገና')) return '1. በዓለ ልደት (ገና)';
      if (text.includes('ከማህጸነ')) return '2. ማኅሌተ ጽጌ';
      return '3. የታኅሣሥ ወር መዝሙራት';
    }
    if (cat === 'የጥር ወር') {
      if (text.includes('ጥምቀት')) return '1. በዓለ ጥምቀት';
      if (text.includes('ቃና')) return '2. ቃና ዘገሊላ';
      return '3. የጥር ወር መዝሙራት';
    }
    if (cat === 'የየካቲት ወር') {
      if (text.includes('ኪዳነ')) return '1. ኪዳነ ምሕረት';
      return '2. የየካቲት ወር መዝሙራት';
    }
    if (cat === 'የመጋቢት ወር') {
      if (text.includes('ሆሣዕና') || text.includes('ጾም')) return '1. ዓቢይ ጾም (ሆሣዕና)';
      return '2. የመጋቢት ወር መዝሙራት';
    }
    if (cat === 'የሚያዝያ ወር') {
      if (text.includes('ትንሣኤ') || text.includes('ፋሲካ')) return '1. በዓለ ትንሣኤ (ፋሲካ)';
      return '2. የሚያዝያ ወር መዝሙራት';
    }
    if (cat === 'የግንቦት ወር') {
      if (text.includes('ልደታ')) return '1. ልደታ ለማርያም';
      if (text.includes('ዕርገት')) return '2. በዓለ ዕርገት';
      return '3. የግንቦት ወር መዝሙራት';
    }
    if (cat === 'የሰኔ ወር') {
      if (text.includes('ጰራቅሊጦስ')) return '1. በዓለ ጰራቅሊጦስ';
      return '2. የሰኔ ወር መዝሙራት';
    }
    if (cat === 'የሐምሌ ወር') {
      return '1. የሐምሌ ወር መዝሙራት';
    }
    if (cat === 'የነሐሴ ወር') {
      if (text.includes('ፍልሰታ')) return '1. ጾመ ፍልሰታ';
      if (text.includes('ታቦር') || text.includes('ቡሄ')) return '2. ደብረ ታቦር (ቡሄ)';
      return '3. የነሐሴ ወር መዝሙራት';
    }

    return cat;
  };

  // Liturgical Date & Daily Hymn
  const ethiopicDate = useMemo(() => getEthiopicDate(), []);
  const initialDaily = useMemo(() => getHymnForEthiopicDate(ethiopicDate), [ethiopicDate]);
  const [dailyIndex, setDailyIndex] = useState<number>(initialDaily.index);
  const dailySynaxarium = useMemo(() => getSynaxariumForDate(ethiopicDate.monthName, ethiopicDate.day), [ethiopicDate]);

  // Modals & Menu State
  const [menuVisible, setMenuVisible] = useState<boolean>(false);
  const [introModalVisible, setIntroModalVisible] = useState<boolean>(false);
  const [aboutModalVisible, setAboutModalVisible] = useState<boolean>(false);
  const [developerModalVisible, setDeveloperModalVisible] = useState<boolean>(false);
  const [supportModalVisible, setSupportModalVisible] = useState<boolean>(false);
  const [contactModalVisible, setContactModalVisible] = useState<boolean>(false);
  const [numberModalVisible, setNumberModalVisible] = useState<boolean>(false);
  const [targetNumberInput, setTargetNumberInput] = useState<string>('');
  const [addToCollectionModalVisible, setAddToCollectionModalVisible] = useState<boolean>(false);
  const [createCollectionModalVisible, setCreateCollectionModalVisible] = useState<boolean>(false);
  const [newCollectionInput, setNewCollectionInput] = useState<string>('');
  const [shareCardModalVisible, setShareCardModalVisible] = useState<boolean>(false);
  const [shareCardTheme, setShareCardTheme] = useState<'gold' | 'emerald' | 'navy'>('gold');
  const [synaxariumModalVisible, setSynaxariumModalVisible] = useState<boolean>(false);
  const [dailyNotificationEnabled, setDailyNotificationEnabled] = useState<boolean>(true);
  const [updateAvailable, setUpdateAvailable] = useState<boolean>(false);

  const checkAppUpdate = async () => {
    try {
      if (__DEV__) return;
      const update = await Updates.checkForUpdateAsync();
      if (update.isAvailable) {
        await Updates.fetchUpdateAsync();
        setUpdateAvailable(true);
      }
    } catch (e) {
      console.log('Error checking updates:', e);
    }
  };

  useEffect(() => {
    checkAppUpdate();
  }, []);

  const reloadAppUpdate = async () => {
    try {
      await Updates.reloadAsync();
    } catch (e) {
      console.log('Error reloading update:', e);
    }
  };

  const checkAppUpdateManual = async () => {
    try {
      if (__DEV__) {
        Alert.alert('የሙከራ ሞድ (Development Mode)', 'በ Expo Go ሙከራ ውስጥ አፕዴት አይፈተሽም። በ APK መልክ ሲጫን በቅጽበት ይፈትሻል።');
        return;
      }
      setAudioLoading(true);
      const update = await Updates.checkForUpdateAsync();
      if (update.isAvailable) {
        await Updates.fetchUpdateAsync();
        setUpdateAvailable(true);
        setAudioLoading(false);
        Alert.alert(
          '🚀 አዲስ የመዝሙር አፕዴት ተገኝቷል!',
          'አዳዲስ መዝሙራትንና ማስተካከያዎችን ለማግኘት አፑን አሁኑኑ ያድሱ።',
          [
            { text: 'በኋላ', style: 'cancel' },
            {
              text: 'አፑን አድስ (Reload App) ›',
              onPress: reloadAppUpdate,
            },
          ]
        );
      } else {
        setAudioLoading(false);
        Alert.alert('ወቅታዊ ነው! ✅', 'አፕሊኬሽኑ በቅርብ ጊዜ የወጣው አዲሱ ቨርዥን ላይ ነው። ምንም አዲስ አፕዴት የለውም።');
      }
    } catch (e) {
      console.log('Error checking update:', e);
      setAudioLoading(false);
      Alert.alert('ወቅታዊ ነው! ✅', 'አፕሊኬሽኑ በቅርብ ጊዜ የወጣው አዲሱ ቨርዥን ላይ ነው።');
    }
  };

  const toggleDailyNotification = async () => {
    const nextVal = !dailyNotificationEnabled;
    setDailyNotificationEnabled(nextVal);
    await AsyncStorage.setItem('DAILY_NOTIF_KEY', JSON.stringify(nextVal));
    Alert.alert(
      'ዕለታዊ መንፈሳዊ ማስታወቂያ',
      nextVal ? 'የኢትዮጵያ ኦርቶዶክስ ተዋሕዶ ዕለታዊ ስንክሳር እና በዓላት ማስታወቂያ በርቷል! ✝️' : 'ማስታወቂያው ጠፍቷል።'
    );
  };

  const [adminMessageInput, setAdminMessageInput] = useState<string>('');
  const [broadcastMessage, setBroadcastMessage] = useState<string | null>(null);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(false);
  const [adminPasscodeInput, setAdminPasscodeInput] = useState<string>('');
  const SECRET_ADMIN_PIN = 'Dh32971097';

  const handleAdminUnlock = () => {
    if (adminPasscodeInput.trim() === SECRET_ADMIN_PIN) {
      setIsAdminUnlocked(true);
      setAdminPasscodeInput('');
      Alert.alert('ተሳክቷል! 🔓', 'የአድሚን አስተዳዳሪ ሳጥን ተከፍቷል። አሁን ማስታወቂያ መላክ ይችላሉ።');
    } else {
      Alert.alert('የተሳሳተ ፒን', 'ያስገቡት የሚስጥር ቁጥር የተሳሳተ ነው።');
    }
  };

  const CLOUD_ANNOUNCEMENT_URL = 'https://api.restful-api.dev/objects/ff808181a2289a8e01a2611370a96ee7';

  const fetchGlobalCloudAnnouncement = async () => {
    try {
      const savedLocal = await AsyncStorage.getItem('ADMIN_BROADCAST_MSG_KEY');
      if (savedLocal) {
        setBroadcastMessage(savedLocal);
      }

      const res = await fetch(CLOUD_ANNOUNCEMENT_URL);
      if (res.ok) {
        const json = await res.json();
        const msg = json?.data?.message;
        if (msg) {
          setBroadcastMessage(msg);
          await AsyncStorage.setItem('ADMIN_BROADCAST_MSG_KEY', msg);
        }
      }
    } catch (e) {
      console.log('Global cloud announcement fetch error:', e);
    }
  };

  useEffect(() => {
    if (broadcastMessage || updateAvailable) {
      Notifications.setBadgeCountAsync(1).catch(() => {});
    } else {
      Notifications.setBadgeCountAsync(0).catch(() => {});
    }
  }, [broadcastMessage, updateAvailable]);

  const sendAdminBroadcastMessage = async () => {
    const msg = adminMessageInput.trim();
    if (!msg) {
      Alert.alert('ማስታወሻ', 'እባክዎ የሚላከውን መልእክት ይጻፉ።');
      return;
    }

    // 1. Instant local state & storage update (0ms response)
    setBroadcastMessage(msg);
    setAdminMessageInput('');
    AsyncStorage.setItem('ADMIN_BROADCAST_MSG_KEY', msg).catch(console.error);

    // 2. Trigger instant local system notification
    Notifications.scheduleNotificationAsync({
      content: {
        title: '📢 የአዘጋጁ ዕለታዊ ማስታወቂያ - ዘማሪ ደረጄ እጅጉ',
        body: msg,
        sound: true,
      },
      trigger: null,
    }).catch(() => {});

    // 3. Background Cloud DB Sync (0.1s non-blocking)
    fetch(CLOUD_ANNOUNCEMENT_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'FreHaymanotAnnouncement',
        data: { message: msg, date: new Date().toISOString() },
      }),
    }).catch((e) => console.log('Global cloud post error:', e));

    Alert.alert('ተሳክቷል! 📡', 'ማስታወቂያዎ በቅጽበት ተልኳል! የአፑ ተጠቃሚዎች አፑን ሲከፍቱ በስልካቸው ያገኙታል።');
  };

  // Hardware Back Button Navigation Handler (Step-by-step backward navigation)
  useEffect(() => {
    const onBackPress = () => {
      if (selectedHymn) {
        setSelectedHymn(null);
        return true;
      }
      if (shareCardModalVisible) {
        setShareCardModalVisible(false);
        return true;
      }
      if (synaxariumModalVisible) {
        setSynaxariumModalVisible(false);
        return true;
      }
      if (introModalVisible) {
        setIntroModalVisible(false);
        return true;
      }
      if (aboutModalVisible) {
        setAboutModalVisible(false);
        return true;
      }
      if (developerModalVisible) {
        setDeveloperModalVisible(false);
        return true;
      }
      if (supportModalVisible) {
        setSupportModalVisible(false);
        return true;
      }
      if (contactModalVisible) {
        setContactModalVisible(false);
        return true;
      }
      if (numberModalVisible) {
        setNumberModalVisible(false);
        return true;
      }
      if (addToCollectionModalVisible) {
        setAddToCollectionModalVisible(false);
        return true;
      }
      if (createCollectionModalVisible) {
        setCreateCollectionModalVisible(false);
        return true;
      }
      if (menuVisible) {
        setMenuVisible(false);
        return true;
      }

      if (showDirectory) {
        if (selectedCategory !== 'ሁሉም' || query !== '' || favoritesOnly || selectedCollectionId !== null) {
          setSelectedCategory('ሁሉም');
          setQuery('');
          setFavoritesOnly(false);
          setSelectedCollectionId(null);
          return true;
        }
        setShowDirectory(false);
        return true;
      }

      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [
    selectedHymn, shareCardModalVisible, synaxariumModalVisible,
    introModalVisible, aboutModalVisible, developerModalVisible, supportModalVisible,
    contactModalVisible, numberModalVisible, addToCollectionModalVisible, createCollectionModalVisible,
    menuVisible, showDirectory, selectedCategory, query, favoritesOnly, selectedCollectionId
  ]);

  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [audioLoading, setAudioLoading] = useState<boolean>(false);

  const playHymnAudio = (hymnNumber: string) => {
    Alert.alert(
      'የቤተክርስቲያናችን ኦፊሴላዊ የቴሌግራም ቻናል',
      'የመዝሙራቱን ኦሪጅናል ዜማዎችና ድምፆች በቤተክርስቲያናችን ቴሌግራም ቻናል ያገኛሉ።',
      [
        { text: 'ሰርዝ', style: 'cancel' },
        { text: 'ቴሌግራም ቻናል ክፈት', onPress: openTelegramChannel }
      ]
    );
  };

  const stopOrPauseAudio = () => {
    playHymnAudio('');
  };

  const [lastReadHymn, setLastReadHymn] = useState<Hymn | null>(null);

  // Load persistent settings on launch & sync with system theme if no manual override
  useEffect(() => {
    (async () => {
      try {
        const savedFavs = await AsyncStorage.getItem(FAVORITES_KEY);
        if (savedFavs) {
          setFavorites(JSON.parse(savedFavs));
        }
        const savedDark = await AsyncStorage.getItem(DARK_MODE_KEY);
        if (savedDark !== null) {
          setIsDarkMode(savedDark === 'true');
        } else if (systemColorScheme) {
          setIsDarkMode(systemColorScheme === 'dark');
        }
        const savedColls = await AsyncStorage.getItem(COLLECTIONS_KEY);
        if (savedColls) {
          setCollections(JSON.parse(savedColls));
        }
        const savedLastRead = await AsyncStorage.getItem(LAST_READ_HYMN_KEY);
        if (savedLastRead) {
          setLastReadHymn(JSON.parse(savedLastRead));
        }
        const savedBroadcast = await AsyncStorage.getItem('ADMIN_BROADCAST_MSG_KEY');
        if (savedBroadcast) {
          setBroadcastMessage(savedBroadcast);
        }
        fetchGlobalCloudAnnouncement();
      } catch (e) {
        console.log('Error loading saved state:', e);
      }
    })();
  }, [systemColorScheme]);

  // Save favorites
  useEffect(() => {
    AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)).catch(console.error);
  }, [favorites]);

  // Save dark mode
  useEffect(() => {
    AsyncStorage.setItem(DARK_MODE_KEY, String(isDarkMode)).catch(console.error);
  }, [isDarkMode]);

  // Save collections
  useEffect(() => {
    AsyncStorage.setItem(COLLECTIONS_KEY, JSON.stringify(collections)).catch(console.error);
  }, [collections]);

  // Reset pagination when filter changes
  useEffect(() => {
    setDisplayLimit(PAGE_SIZE);
  }, [query, selectedCategory, favoritesOnly, selectedCollectionId]);

  const [hymnNote, setHymnNote] = useState<string>('');

  useEffect(() => {
    if (selectedHymn) {
      AsyncStorage.getItem(`@church_hymns_note_${selectedHymn.id}`)
        .then((savedNote) => setHymnNote(savedNote || ''))
        .catch(() => setHymnNote(''));
    }
  }, [selectedHymn]);

  const handleNoteChange = (text: string) => {
    setHymnNote(text);
    if (selectedHymn) {
      AsyncStorage.setItem(`@church_hymns_note_${selectedHymn.id}`, text).catch(console.error);
    }
  };

  const dailyHymn = useMemo(() => {
    return hymnsDatabase[dailyIndex % hymnsDatabase.length] || hymnsDatabase[0];
  }, [dailyIndex]);

  const shuffleDailyHymn = () => {
    const randomIndex = Math.floor(Math.random() * hymnsDatabase.length);
    setDailyIndex(randomIndex);
  };

  const monthCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    categories.forEach((cat) => {
      if (cat !== 'ሁሉም') {
        counts[cat] = hymnsDatabase.filter((h) => h.category === cat).length;
      }
    });
    return counts;
  }, []);

  const theme = useMemo(() => {
    const isDark = isDarkMode;
    return {
      safeAreaBg: isDark ? '#0A110D' : '#F6F4EE',
      topBarText: isDark ? '#EBF4F0' : '#123C32',
      topBarSubText: isDark ? '#8DA89C' : '#6A7D75',
      eyebrowText: isDark ? '#E5C47F' : '#967C4C',
      heroBg: isDark ? '#09211B' : '#123C32',
      searchBoxBg: isDark ? '#16221C' : '#FFFFFF',
      searchBoxBorder: isDark ? '#23382D' : '#E5E3D8',
      searchBoxText: isDark ? '#EFF6F2' : '#1C382E',
      searchBoxPlaceholder: isDark ? '#6B8579' : '#8A9188',
      sectionTitle: isDark ? '#EFF6F2' : '#123C32',
      sectionSubtitle: isDark ? '#8DA89C' : '#76857D',
      countBadgeBg: isDark ? '#1E2C24' : '#E9E7DC',
      countBadgeText: isDark ? '#A1BAAC' : '#647067',
      categoryChipBg: isDark ? '#16221C' : '#ECE9E0',
      categoryChipText: isDark ? '#8DA89C' : '#6D756C',
      categoryChipActiveBg: isDark ? '#E5C47F' : '#123C32',
      categoryChipActiveText: isDark ? '#0A110D' : '#FFFDF6',
      hymnCardBg: isDark ? '#14201A' : '#FFFFFF',
      hymnCardBorder: isDark ? '#23362B' : '#EBE8DF',
      hymnNumberBg: isDark ? '#1F2E26' : '#F1EFE6',
      hymnNumberText: isDark ? '#E5C47F' : '#967C4C',
      hymnTitleText: isDark ? '#EFF6F2' : '#1F382E',
      hymnDescriptionText: isDark ? '#92A89C' : '#899086',
      cardDividerBg: isDark ? '#1E2E25' : '#F0EDE3',
      categoryLabelText: isDark ? '#92A89C' : '#7D857C',
      detailSheetBg: isDark ? '#0F1A14' : '#FAF8F2',
      detailTitleText: isDark ? '#EFF6F2' : '#123C32',
      detailCategoryText: isDark ? '#92A89C' : '#76857D',
      lyricsControlBarBg: isDark ? '#1A2A21' : '#EBE7DD',
      fontBtnBg: isDark ? '#23372C' : '#FFFFFF',
      fontBtnBorder: isDark ? '#334D3F' : '#D5D1C3',
      fontBtnText: isDark ? '#EFF6F2' : '#123C32',
      stanzaBoxBg: isDark ? '#16231C' : '#FFFFFF',
      stanzaBoxBorder: isDark ? '#263B2F' : '#E7E4D8',
      stanzaText: isDark ? '#EAF3ED' : '#1B332A',
      authorNoteText: isDark ? '#92A89C' : '#838A80',
      closeFooterBtnBg: isDark ? '#E5C47F' : '#123C32',
      closeFooterBtnText: isDark ? '#0A110D' : '#FFFDF6',
      emptyStateBg: isDark ? '#14201A' : '#FFFFFF',
      loadMoreBtnBg: isDark ? '#1A2A21' : '#E9E7DC',
      loadMoreBtnText: isDark ? '#E5C47F' : '#123C32',
      modalBg: isDark ? '#132019' : '#FFFFFF',
      dailyCardBg: isDark ? '#16271F' : '#FEFCF5',
      dailyCardBorder: isDark ? '#2E4437' : '#E8E1CD',
      cardAccentBg: isDark ? '#192C23' : '#F3F1E6',
    };
  }, [isDarkMode]);

  const activeCollection = useMemo(() => {
    return collections.find((c) => c.id === selectedCollectionId) || null;
  }, [collections, selectedCollectionId]);

  const visibleHymns = useMemo(() => {
    const rawQuery = query.trim().toLocaleLowerCase();
    if (!rawQuery) {
      return hymnsDatabase.filter((hymn) => {
        const matchesCategory = selectedCategory === 'ሁሉም' || hymn.category === selectedCategory;
        const matchesFavorites = !favoritesOnly || favorites.includes(hymn.id);
        const matchesCollection = !selectedCollectionId || (activeCollection && activeCollection.hymnIds.includes(hymn.id));
        return matchesCategory && matchesFavorites && matchesCollection;
      });
    }

    const isNumeric = /^\d+$/.test(rawQuery);
    const numQuery = isNumeric ? parseInt(rawQuery, 10) : null;
    const searchTerms = rawQuery.split(/\s+/).filter(Boolean);

    const filtered = hymnsDatabase.filter((hymn) => {
      const matchesCategory = selectedCategory === 'ሁሉም' || hymn.category === selectedCategory;
      const matchesFavorites = !favoritesOnly || favorites.includes(hymn.id);
      const matchesCollection = !selectedCollectionId || (activeCollection && activeCollection.hymnIds.includes(hymn.id));
      if (!matchesCategory || !matchesFavorites || !matchesCollection) return false;

      if (isNumeric && numQuery !== null) {
        const hymnNumInt = parseInt(hymn.number, 10);
        if (hymnNumInt === numQuery || hymn.number.includes(rawQuery) || hymn.id.includes(rawQuery)) {
          return true;
        }
      }

      const titleLower = hymn.title.toLocaleLowerCase();
      const catLower = hymn.category.toLocaleLowerCase();
      const descLower = hymn.description.toLocaleLowerCase();
      const versesLower = hymn.verses.join(' ').toLocaleLowerCase();
      const hymnNum = hymn.number.toLocaleLowerCase();

      const combinedText = `${titleLower} ${descLower} ${catLower} ${versesLower} ${hymnNum}`;
      return searchTerms.every(term => combinedText.includes(term));
    });

    return filtered.sort((a, b) => {
      if (isNumeric && numQuery !== null) {
        const aNum = parseInt(a.number, 10);
        const bNum = parseInt(b.number, 10);
        if (aNum === numQuery) return -1;
        if (bNum === numQuery) return 1;
      }
      const aTitleExact = a.title.toLocaleLowerCase().startsWith(rawQuery);
      const bTitleExact = b.title.toLocaleLowerCase().startsWith(rawQuery);
      if (aTitleExact && !bTitleExact) return -1;
      if (!aTitleExact && bTitleExact) return 1;
      return 0;
    });
  }, [activeCollection, favorites, favoritesOnly, query, selectedCategory, selectedCollectionId]);

  const paginatedHymns = useMemo(() => {
    return visibleHymns.slice(0, displayLimit);
  }, [visibleHymns, displayLimit]);

  const openHymnDetail = (hymn: Hymn) => {
    setSelectedHymn(hymn);
    setLastReadHymn(hymn);
    AsyncStorage.setItem(LAST_READ_HYMN_KEY, JSON.stringify(hymn)).catch(console.error);
  };

  const toggleFavorite = (id: string) => {
    setFavorites((current) =>
      current.includes(id) ? current.filter((favorite) => favorite !== id) : [...current, id],
    );
  };

  const createNewCollection = () => {
    const name = newCollectionInput.trim();
    if (!name) return;
    const newCol: Collection = {
      id: String(Date.now()),
      name,
      hymnIds: [],
    };
    setCollections((prev) => [...prev, newCol]);
    setNewCollectionInput('');
    setCreateCollectionModalVisible(false);
    Alert.alert('ተሳክቷል', `«${name}» የተሰኘ አዲስ የመዝሙር ስብስብ ተፈጥሯል።`);
  };

  const toggleHymnInCollection = (collectionId: string, hymnId: string) => {
    setCollections((prev) =>
      prev.map((col) => {
        if (col.id === collectionId) {
          const exists = col.hymnIds.includes(hymnId);
          const newIds = exists
            ? col.hymnIds.filter((id) => id !== hymnId)
            : [...col.hymnIds, hymnId];
          return { ...col, hymnIds: newIds };
        }
        return col;
      }),
    );
  };

  const increaseFontSize = () => setLyricsFontSize((prev) => Math.min(prev + 2, 26));
  const decreaseFontSize = () => setLyricsFontSize((prev) => Math.max(prev - 2, 13));
  const loadMore = () => setDisplayLimit((prev) => prev + PAGE_SIZE);

  const handleQuickJump = () => {
    const num = targetNumberInput.trim().padStart(3, '0');
    const found = hymnsDatabase.find((h) => h.number === num || h.id === num);
    if (found) {
      setNumberModalVisible(false);
      setTargetNumberInput('');
      openHymnDetail(found);
    } else {
      Alert.alert('መዝሙር አልተገኘም', `ቁጥር ${targetNumberInput} ያለ መዝሙር አልተገኘም። እባክዎ ከ001 እስከ 1602 ያሰቡትን ቁጥር ያስገቡ።`);
    }
  };

  const shareHymnLyrics = async (hymn: Hymn) => {
    try {
      const shareText = `መዝሙር ቁጥር ${hymn.number} - ${hymn.title}\n\n${hymn.verses.join('\n\n')}\n\n— የመከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል ፍሬ-ሃይማኖት ሰንበት ት/ቤት መዝሙር ደብተር`;
      await Share.share({
        message: shareText,
        title: hymn.title,
      });
    } catch (error) {
      console.log('Error sharing hymn:', error);
    }
  };

  const openPhone = async () => {
    try {
      await Linking.openURL('tel:0923704897');
    } catch {
      Alert.alert('ስልክ ቁጥር', '0923704897');
    }
  };

  const openEmail = async () => {
    try {
      await Linking.openURL('mailto:handipc12@gmail.com');
    } catch {
      Alert.alert('ኢሜይል', 'handipc12@gmail.com');
    }
  };

  const openTelegram = async () => {
    try {
      await Linking.openURL('https://t.me/handi_z_mikahel');
    } catch {
      Alert.alert('ቴሌግራም', '@handi_z_mikahel');
    }
  };

  const openWebsite = async () => {
    try {
      await Linking.openURL('https://frehaymanot.com/');
    } catch {
      Alert.alert('ድረ-ገጽ', 'https://frehaymanot.com/');
    }
  };

  const openAhriWb = async () => {
    try {
      await Linking.openURL('https://wb.ahri.gov.et');
    } catch {
      Alert.alert('ድረ-ገጽ', 'https://wb.ahri.gov.et');
    }
  };

  const openAhriItHelp = async () => {
    try {
      await Linking.openURL('https://ithelp.ahri.gov.et');
    } catch {
      Alert.alert('ድረ-ገጽ', 'https://ithelp.ahri.gov.et');
    }
  };

  const openAhriId = async () => {
    try {
      await Linking.openURL('https://id.ahri.gov.et/');
    } catch {
      Alert.alert('ድረ-ገጽ', 'https://id.ahri.gov.et/');
    }
  };

  const openTikTok = async () => {
    try {
      await Linking.openURL('https://www.tiktok.com/@yefrehaymanot?_r=1&_t=ZS-9ARBElH9dEj');
    } catch {
      Alert.alert('ቲክቶክ', '@yefrehaymanot');
    }
  };

  const openFacebook = async () => {
    try {
      await Linking.openURL('https://www.facebook.com/share/1CRcXqU4cG/?mibextid=wwXIfr');
    } catch {
      Alert.alert('ፌስቡክ', 'https://www.facebook.com/share/1CRcXqU4cG/');
    }
  };

  const openTelegramChannel = async () => {
    try {
      await Linking.openURL('https://t.me/frehaymanote');
    } catch {
      Alert.alert('ቴሌግራም ቻናል', 'https://t.me/frehaymanote');
    }
  };

  const openYouTube = async () => {
    try {
      await Linking.openURL('https://www.youtube.com/@frehaymanot12');
    } catch {
      Alert.alert('ዩቲዩብ', 'https://www.youtube.com/@frehaymanot12');
    }
  };

  const renderMainContent = () => {
    if (!showDirectory) {
      return (
        <View>
          {/* In-App OTA Update Banner */}
          {updateAvailable && (
            <View style={[styles.updateBannerCard, { backgroundColor: '#123C32', borderColor: '#E5C47F' }]}>
              <View style={styles.updateBannerHeaderRow}>
                <Text style={{ fontSize: 22 }}>🚀</Text>
                <View style={{ marginLeft: 10, flex: 1 }}>
                  <Text style={styles.updateBannerTitle}>አዲስ የመዝሙር አፕዴት ተገኝቷል!</Text>
                  <Text style={styles.updateBannerSub}>አዳዲስ መዝሙራትንና ማስተካከያዎችን ለማግኘት አፑን አሁኑኑ ያድሱ።</Text>
                </View>
              </View>
              <Pressable
                onPress={reloadAppUpdate}
                style={styles.updateReloadBtn}
              >
                <Text style={styles.updateReloadBtnText}>አፑን አድስ (Reload App) ›</Text>
              </Pressable>
            </View>
          )}

          {/* Admin Broadcast Message Banner Card */}
          {broadcastMessage && (
            <View style={[styles.broadcastCard, { backgroundColor: '#123C32', borderColor: '#E5C47F', marginBottom: 12 }]}>
              <View style={styles.broadcastHeaderRow}>
                <Text style={{ fontSize: 20 }}>📢</Text>
                <View style={{ marginLeft: 8, flex: 1 }}>
                  <Text style={styles.broadcastTitle}>የአዘጋጁ ዕለታዊ ማስታወቂያ</Text>
                  <Text style={styles.broadcastDate}>ዘማሪ ደረጄ እጅጉ</Text>
                </View>
                <Pressable
                  onPress={() => {
                    setBroadcastMessage(null);
                    AsyncStorage.removeItem('ADMIN_BROADCAST_MSG_KEY').catch(console.error);
                  }}
                  hitSlop={8}
                >
                  <Text style={{ color: '#E5C47F', fontSize: 16, fontWeight: '800' }}>×</Text>
                </Pressable>
              </View>

              <Text style={styles.broadcastText}>
                {broadcastMessage}
              </Text>
            </View>
          )}

          {/* GRAND FRONT PAGE HERO DASHBOARD */}
          <View style={[styles.grandFrontHeroCard, { backgroundColor: theme.heroBg }]}>
            <View style={styles.heroGlow} />
            <Text style={styles.frontPageCrossEyebrow}>
              በስመአብ ወወልድ ወመንፈስ ቅዱስ አሐዱ አምላክ አሜን
            </Text>
            {/* Church Building Banner Photo */}
            <View style={styles.churchBannerPhotoContainer}>
              <Image
                source={require('./assets/church-banner.jpg')}
                style={styles.churchBannerPhotoImg}
                resizeMode="cover"
              />
            </View>
            <Text style={styles.frontPageCathedralName}>
              መከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል
            </Text>
            <Text style={styles.frontPageSchoolName}>
              ፍሬ-ሃይማኖት ሰንበት ትምህርት ቤት
            </Text>
            <Text style={styles.frontPageMainTitle}>
              ፍሬ-ሃይማኖት መዝሙር ደብተር
            </Text>
            {/* GRAND CTA BUTTON: OPEN HYMN DIRECTORY */}
            <Pressable
              onPress={() => {
                setShowDirectory(true);
                setSelectedCategory('ሁሉም');
              }}
              style={styles.grandCtaGoBtn}
            >
              <Text style={styles.grandCtaGoBtnText}>
                📖 ወደ መዝሙራቱ ማውጫ ግባ ›
              </Text>
            </Pressable>
            <View style={styles.heroRule}><View style={styles.heroRuleAccent} /></View>
            <Text style={styles.heroQuote}>“በመዝሙርና በውዳሴ እግዚአብሔርን አመስግኑ”</Text>
          </View>

          {/* Crystal Clear Auto-Resume / Continue Reading Banner */}
          {lastReadHymn && (
            <Pressable
              onPress={() => openHymnDetail(lastReadHymn)}
              style={[
                styles.autoResumeCard,
                { backgroundColor: theme.dailyCardBg, borderColor: theme.dailyCardBorder, marginTop: 14 },
              ]}
            >
              <View style={styles.autoResumeHeaderRow}>
                <View style={styles.autoResumeBadgePill}>
                  <Text style={styles.autoResumeBadgeText}>📖 ካቆሙበት ይቀጥሉ</Text>
                </View>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    setLastReadHymn(null);
                    AsyncStorage.removeItem(LAST_READ_HYMN_KEY).catch(console.error);
                  }}
                  hitSlop={8}
                >
                  <Text style={{ fontSize: 16, color: theme.sectionSubtitle, fontWeight: '800' }}>×</Text>
                </Pressable>
              </View>

              <Text style={[styles.autoResumeHymnTitle, { color: theme.detailTitleText }]}>
                መዝሙር ቁ. {lastReadHymn.number} — {lastReadHymn.title}
              </Text>
              <Text style={[styles.autoResumeHymnSub, { color: theme.eyebrowText }]}>
                {lastReadHymn.category} • {lastReadHymn.description}
              </Text>

              <View style={styles.autoResumeActionRow}>
                <Text style={[styles.autoResumeActionBtnText, { color: theme.hymnNumberText }]}>
                  ቀጥታ ወደ መዝሙሩ ግባ ›
                </Text>
              </View>
            </Pressable>
          )}
        </View>
      );
    }

    return (
      <View>
        {/* Top Back to Home Button Bar */}
        <View style={styles.directoryNavTopRow}>
          <Pressable
            onPress={() => {
              if (query !== '' || favoritesOnly || selectedCollectionId !== null) {
                setQuery('');
                setFavoritesOnly(false);
                setSelectedCollectionId(null);
              } else if (selectedCategory !== 'ሁሉም') {
                setSelectedCategory('ሁሉም');
              } else {
                setShowDirectory(false);
              }
            }}
            style={[styles.backNavBtn, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
          >
            <Text style={[styles.backNavBtnText, { color: theme.topBarText }]}>
              {(selectedCategory !== 'ሁሉም' || query !== '' || favoritesOnly || selectedCollectionId !== null)
                ? '← ወደ ወራቶቹ ማውጫ ተመለስ'
                : '← ወደ ዋናው ገፅ ተመለስ'}
            </Text>
          </Pressable>
        </View>

        {/* Search Bar */}
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder },
          ]}
        >
          <Text style={[styles.searchIcon, { color: theme.searchBoxPlaceholder }]}>⌕</Text>
          <TextInput
            accessibilityLabel="መዝሙር ፈልግ"
            value={query}
            onChangeText={setQuery}
            placeholder="በርዕስ፣ በቁጥር፣ በቃል ወይም በምድብ ፈልግ"
            placeholderTextColor={theme.searchBoxPlaceholder}
            style={[styles.searchInput, { color: theme.searchBoxText }]}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} accessibilityLabel="ፍለጋውን አጽዳ">
              <Text style={[styles.clearSearch, { color: theme.searchBoxPlaceholder }]}>×</Text>
            </Pressable>
          )}
        </View>

        {selectedCategory === 'ሁሉም' && !query && !favoritesOnly && !selectedCollectionId ? (
          <View style={{ marginTop: 12 }}>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={[styles.sectionTitle, { color: theme.sectionTitle }]}>
                  📅 የመዝሙራት ወርሃዊ ማውጫዎች
                </Text>
                <Text style={[styles.sectionSubtitle, { color: theme.sectionSubtitle }]}>
                  የሚፈልጉትን ወር በመምረጥ በወሩ ስር ያሉትን መዝሙሮች ይመልከቱ፦
                </Text>
              </View>
            </View>

            {/* Vertical List of Month Cards */}
            <View style={{ gap: 10, marginTop: 12 }}>
              {categories.map((cat) => {
                if (cat === 'ሁሉም') return null;
                const count = monthCategoryCounts[cat] || 0;
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setSelectedCategory(cat)}
                    style={[
                      styles.monthDirectoryCard,
                      { backgroundColor: theme.hymnCardBg, borderColor: theme.hymnCardBorder },
                    ]}
                  >
                    <View style={[styles.monthCardIconBadge, { backgroundColor: theme.hymnNumberBg }]}>
                      <Text style={[styles.monthCardIconText, { color: theme.hymnNumberText }]}>📅</Text>
                    </View>
                    <View style={styles.monthCardCopy}>
                      <Text style={[styles.monthCardTitle, { color: theme.hymnTitleText }]}>
                        {cat}
                      </Text>
                      <Text style={[styles.monthCardSub, { color: theme.hymnDescriptionText }]}>
                        {count} መዝሙሮች በጥራት የተካተቱ
                      </Text>
                    </View>
                    <View style={[styles.monthCardBtnPill, { backgroundColor: theme.closeFooterBtnBg }]}>
                      <Text style={[styles.monthCardBtnPillText, { color: theme.closeFooterBtnText }]}>
                        ክፈት ›
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : (
          <View>
            {/* Custom Collections (Playlists) Bar */}
            <View style={styles.collectionBarHeader}>
              <Text style={[styles.collectionBarTitle, { color: theme.sectionTitle }]}>
                📁 የግል የመዝሙር ስብስቦች (My Collections)
              </Text>
              <Pressable
                onPress={() => setCreateCollectionModalVisible(true)}
                style={[styles.addCollectionBtn, { backgroundColor: theme.closeFooterBtnBg }]}
              >
                <Text style={[styles.addCollectionBtnText, { color: theme.closeFooterBtnText }]}>
                  + አዲስ ስብስብ ፍጠር
                </Text>
              </Pressable>
            </View>

            {collections.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryList}>
                <Pressable
                  onPress={() => setSelectedCollectionId(null)}
                  style={[
                    styles.categoryChip,
                    {
                      backgroundColor: !selectedCollectionId ? theme.categoryChipActiveBg : theme.categoryChipBg,
                      borderColor: !selectedCollectionId ? theme.categoryChipActiveBg : theme.categoryChipBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.categoryText,
                      { color: !selectedCollectionId ? theme.categoryChipActiveText : theme.categoryChipText },
                      !selectedCollectionId && styles.categoryTextActiveBold,
                    ]}
                  >
                    ሁሉም ስብስቦች
                  </Text>
                </Pressable>

                {collections.map((col) => {
                  const active = selectedCollectionId === col.id;
                  return (
                    <Pressable
                      key={col.id}
                      onPress={() => {
                        setSelectedCollectionId(col.id);
                        if (favoritesOnly) setFavoritesOnly(false);
                      }}
                      style={[
                        styles.categoryChip,
                        {
                          backgroundColor: active ? theme.categoryChipActiveBg : theme.categoryChipBg,
                          borderColor: active ? theme.categoryChipActiveBg : theme.categoryChipBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.categoryText,
                          { color: active ? theme.categoryChipActiveText : theme.categoryChipText },
                          active && styles.categoryTextActiveBold,
                        ]}
                      >
                        📁 {col.name} ({col.hymnIds.length})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {/* Categories Selector */}
            <View style={styles.sectionHeading}>
              <View>
                <Text style={[styles.sectionTitle, { color: theme.sectionTitle }]}>
                  {favoritesOnly
                    ? 'ተወዳጅ መዝሙሮች'
                    : activeCollection
                      ? `ስብስብ፦ ${activeCollection.name}`
                      : selectedCategory}
                </Text>
                <Text style={[styles.sectionSubtitle, { color: theme.sectionSubtitle }]}>
                  {favoritesOnly
                    ? 'የመረጧቸው ተወዳጅ መዝሙሮች'
                    : activeCollection
                      ? `በ«${activeCollection.name}» ስብስብ ውስጥ ያሉ መዝሙሮች`
                      : `በ«${selectedCategory}» ስር ያሉ መዝሙሮች`}
                </Text>
              </View>
              <View style={[styles.countBadge, { backgroundColor: theme.countBadgeBg }]}>
                <Text style={[styles.countText, { color: theme.countBadgeText }]}>
                  {String(visibleHymns.length)} መዝሙሮች
                </Text>
              </View>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryList}>
              {categories.map((category) => {
                const active = selectedCategory === category && !favoritesOnly && !selectedCollectionId;
                return (
                  <Pressable
                    key={category}
                    onPress={() => {
                      setSelectedCategory(category);
                      if (favoritesOnly) setFavoritesOnly(false);
                      if (selectedCollectionId) setSelectedCollectionId(null);
                    }}
                    style={[
                      styles.categoryChip,
                      { backgroundColor: active ? theme.categoryChipActiveBg : theme.categoryChipBg, borderColor: active ? theme.categoryChipActiveBg : theme.categoryChipBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryText,
                        { color: active ? theme.categoryChipActiveText : theme.categoryChipText },
                        active && styles.categoryTextActiveBold,
                      ]}
                    >
                      {category}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Hierarchical Sub-Folder Accordion Hymn List (Exact match to user drawing!) */}
            <View style={styles.hymnList}>
              {(() => {
                if (selectedCategory !== 'ሁሉም' && !query && !favoritesOnly && !selectedCollectionId) {
                  // Group hymns into sub-folders
                  const subGroups: Record<string, Hymn[]> = {};
                  visibleHymns.forEach((hymn) => {
                    const subName = getHymnSubCategory(hymn);
                    if (!subGroups[subName]) subGroups[subName] = [];
                    subGroups[subName].push(hymn);
                  });

                  const sortedSubKeys = Object.keys(subGroups).sort();

                  return sortedSubKeys.map((subName) => {
                    const isOpen = !!openSubFolders[subName]; // Closed by default for clean browsing & maximum speed!
                    const hymnsInSub = subGroups[subName];

                    return (
                      <View key={subName} style={[styles.subFolderWrapperCard, { backgroundColor: theme.dailyCardBg, borderColor: theme.dailyCardBorder, marginTop: 10 }]}>
                        {/* Sub-Folder Header Button (Exact match to drawing!) */}
                        <Pressable
                          onPress={() => toggleSubFolder(subName)}
                          style={[styles.subFolderHeaderRow, { backgroundColor: theme.cardAccentBg }]}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                            <Text style={{ fontSize: 16, marginRight: 8 }}>📁</Text>
                            <Text style={[styles.subFolderTitleText, { color: theme.detailTitleText }]}>
                              {subName}
                            </Text>
                            <View style={[styles.subFolderBadgePill, { backgroundColor: theme.countBadgeBg, marginLeft: 8 }]}>
                              <Text style={[styles.subFolderBadgeText, { color: theme.countBadgeText }]}>
                                {hymnsInSub.length} መዝሙሮች
                              </Text>
                            </View>
                          </View>
                          <Text style={[styles.subFolderArrowText, { color: theme.eyebrowText }]}>
                            {isOpen ? '▲' : '▼'}
                          </Text>
                        </Pressable>

                        {/* Collapsible Sub-Folder Hymns List */}
                        {isOpen && (
                          <View style={{ gap: 8, padding: 8 }}>
                            {hymnsInSub.map((hymn) => {
                              const isFavorite = favorites.includes(hymn.id);
                              const firstVerseSnippet = hymn.verses[0] ? hymn.verses[0].split('\n')[0] : '';
                              return (
                                <View
                                  key={hymn.id}
                                  style={[
                                    styles.hymnCard,
                                    { backgroundColor: theme.hymnCardBg, borderColor: theme.hymnCardBorder },
                                  ]}
                                >
                                  <Pressable
                                    accessibilityRole="button"
                                    onPress={() => openHymnDetail(hymn)}
                                    style={styles.hymnMain}
                                  >
                                    <View style={[styles.hymnNumber, { backgroundColor: theme.hymnNumberBg }]}>
                                      <Text style={[styles.hymnNumberText, { color: theme.hymnNumberText }]}>
                                        {hymn.number}
                                      </Text>
                                    </View>
                                    <View style={styles.hymnCopy}>
                                      <Text style={[styles.hymnTitle, { color: theme.hymnTitleText }]}>
                                        {hymn.title}
                                      </Text>
                                      {firstVerseSnippet ? (
                                        <Text style={[styles.hymnDescription, { color: theme.hymnDescriptionText }]} numberOfLines={1}>
                                          “{firstVerseSnippet}”
                                        </Text>
                                      ) : null}
                                    </View>
                                    <Text style={[styles.chevron, { color: theme.categoryLabelText }]}>›</Text>
                                  </Pressable>
                                  <View style={[styles.cardDivider, { backgroundColor: theme.cardDividerBg }]} />
                                  <View style={styles.cardFooter}>
                                    <View style={styles.categoryLabel}>
                                      <View style={styles.categoryDot} />
                                      <Text style={[styles.categoryLabelText, { color: theme.categoryLabelText }]}>
                                        {hymn.category} {hymn.zema ? `• ${hymn.zema}` : ''}
                                      </Text>
                                    </View>
                                    <Pressable
                                      accessibilityRole="button"
                                      accessibilityLabel={isFavorite ? 'ከተወዳጆች አስወግድ' : 'ወደ ተወዳጆች ጨምር'}
                                      onPress={() => toggleFavorite(hymn.id)}
                                      hitSlop={8}
                                    >
                                      <Text style={[styles.favoriteIcon, isFavorite && styles.favoriteIconActive]}>
                                        {isFavorite ? '♥' : '♡'}
                                      </Text>
                                    </Pressable>
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    );
                  });
                }

                // Standard flat list for All/Search/Favorites
                return paginatedHymns.map((hymn) => {
                  const isFavorite = favorites.includes(hymn.id);
                  const firstVerseSnippet = hymn.verses[0] ? hymn.verses[0].split('\n')[0] : '';
                  return (
                    <View
                      key={hymn.id}
                      style={[
                        styles.hymnCard,
                        { backgroundColor: theme.hymnCardBg, borderColor: theme.hymnCardBorder },
                      ]}
                    >
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => openHymnDetail(hymn)}
                        style={styles.hymnMain}
                      >
                        <View style={[styles.hymnNumber, { backgroundColor: theme.hymnNumberBg }]}>
                          <Text style={[styles.hymnNumberText, { color: theme.hymnNumberText }]}>
                            {hymn.number}
                          </Text>
                        </View>
                        <View style={styles.hymnCopy}>
                          <Text style={[styles.hymnTitle, { color: theme.hymnTitleText }]}>
                            {hymn.title}
                          </Text>
                          {firstVerseSnippet ? (
                            <Text
                              style={[styles.hymnDescription, { color: theme.hymnDescriptionText }]}
                              numberOfLines={1}
                            >
                              “{firstVerseSnippet}”
                            </Text>
                          ) : (
                            <Text style={[styles.hymnDescription, { color: theme.hymnDescriptionText }]}>
                              {hymn.description}
                            </Text>
                          )}
                        </View>
                        <Text style={[styles.chevron, { color: theme.categoryLabelText }]}>›</Text>
                      </Pressable>
                      <View style={[styles.cardDivider, { backgroundColor: theme.cardDividerBg }]} />
                      <View style={styles.cardFooter}>
                        <View style={styles.categoryLabel}>
                          <View style={styles.categoryDot} />
                          <Text style={[styles.categoryLabelText, { color: theme.categoryLabelText }]}>
                            {hymn.category} {hymn.zema ? `• ${hymn.zema}` : ''}
                          </Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={isFavorite ? 'ከተወዳጆች አስወግድ' : 'ወደ ተወዳጆች ጨምር'}
                          onPress={() => toggleFavorite(hymn.id)}
                          hitSlop={8}
                        >
                          <Text style={[styles.favoriteIcon, isFavorite && styles.favoriteIconActive]}>
                            {isFavorite ? '♥' : '♡'}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                });
              })()}

              {!query && paginatedHymns.length < visibleHymns.length && (
                <Pressable
                  onPress={loadMore}
                  style={[styles.loadMoreBtn, { backgroundColor: theme.loadMoreBtnBg }]}
                >
                  <Text style={[styles.loadMoreBtnText, { color: theme.loadMoreBtnText }]}>
                    ተጨማሪ መዝሙሮችን አሳይ ({visibleHymns.length - paginatedHymns.length} ይቀራሉ)
                  </Text>
                </Pressable>
              )}

              {visibleHymns.length === 0 && (
                <View
                  style={[
                    styles.emptyState,
                    { backgroundColor: theme.emptyStateBg, borderColor: theme.hymnCardBorder },
                  ]}
                >
                  <Text style={styles.emptyIcon}>{favoritesOnly ? '♡' : '⌕'}</Text>
                  <Text style={[styles.emptyTitle, { color: theme.hymnTitleText }]}>
                    {favoritesOnly ? 'ተወዳጅ መዝሙር የለም' : 'ምንም መዝሙር አልተገኘም'}
                  </Text>
                  <Text style={[styles.emptyCaption, { color: theme.sectionSubtitle }]}>
                    {favoritesOnly
                      ? 'በመዝሙሩ ላይ ያለውን የልብ ምልክት በመጫን ተወዳጅ ያድርጉ።'
                      : 'ሌላ ቃል፣ ቁጥር ወይም ምድብ ይሞክሩ።'}
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.safeAreaBg }]}>
      <StatusBar style={isDarkMode ? 'light' : 'dark'} />
      <ScrollView ref={mainScrollViewRef} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {/* Header Bar */}
        <View style={styles.topBar}>
          <View style={styles.topBarRow}>
            <View style={{ position: 'relative' }}>
              <Image
                source={require('./assets/church-logo.png')}
                style={styles.brandLogo}
                accessibilityLabel="የፍሬ-ሃይማኖት ሰንበት ት/ቤት ሎጎ"
                resizeMode="contain"
              />
              {(broadcastMessage || updateAvailable) && (
                <View style={styles.redBadgeDot} />
              )}
            </View>
            <View style={styles.brandTextGroup}>
              <Text style={[styles.brandName, { color: theme.topBarText }]}>ፍሬ-ሃይማኖት መዝሙር ደብተር</Text>
              <Text style={[styles.brandSub, { color: theme.topBarSubText }]}>ፍሬ-ሃይማኖት ሰንበት ት/ቤት</Text>
            </View>

            {/* Quick Action Pills Row */}
            <View style={styles.actionButtonsRow}>
              {/* Quick Jump Number Button */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="በቁጥር ፈልግ"
                onPress={() => setNumberModalVisible(true)}
                style={[styles.topAction, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
              >
                <Text style={styles.topActionIconText}>#️⃣</Text>
              </Pressable>

              {/* Dark Mode Toggle */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isDarkMode ? 'ወደ ብርሃን ገጽታ መቀየሪያ' : 'ወደ ጨለማ ገጽታ መቀየሪያ'}
                onPress={() => setIsDarkMode((prev) => !prev)}
                style={[styles.topAction, isDarkMode && styles.topActionActiveDark]}
              >
                <Text style={styles.topActionIconText}>{isDarkMode ? '☀️' : '🌙'}</Text>
              </Pressable>

              {/* 3-DOTS MAIN MENU BUTTON (⋮) */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="ዋና ማውጫ"
                onPress={() => setMenuVisible(true)}
                style={[styles.topAction, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, position: 'relative' }]}
              >
                <Text style={[styles.topActionIconText, { fontSize: 20, fontWeight: '800' }]}>⋮</Text>
                {(broadcastMessage || updateAvailable) && (
                  <View style={[styles.redBadgeDot, { top: -2, right: -2 }]} />
                )}
              </Pressable>
            </View>
          </View>
        </View>

        {/* HOME DASHBOARD VIEW */}
        {renderMainContent()}

        {/* Footer with Developer Link */}
        <Pressable onPress={() => setDeveloperModalVisible(true)} style={styles.footerNoteBox}>
          <Text style={[styles.footerNote, { color: theme.sectionSubtitle }]}>
            ፍሬ-ሃይማኖት መዝሙር ደብተር · ለምስጋና እና ለውዳሴ
          </Text>
          <Text style={[styles.footerSubNote, { color: theme.eyebrowText }]}>
            👤 ስለ አዘጋጁ መረጃ ይመልከቱ
          </Text>
        </Pressable>
      </ScrollView>

      {/* 3-DOTS POPUP DROPDOWN MENU MODAL */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={menuVisible}
        onRequestClose={() => setMenuVisible(false)}
      >
        <SafeAreaView style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdropPress} onPress={() => setMenuVisible(false)} />
          <View style={[styles.menuDropdownCard, { backgroundColor: theme.modalBg, borderColor: theme.eyebrowText }]}>
            <Text style={[styles.menuDropdownHeaderTitle, { color: theme.eyebrowText }]}>
              ⋮ ዋና ማውጫ (Menu)
            </Text>

            <View style={[styles.detailDivider, { backgroundColor: theme.cardDividerBg, marginVertical: 8 }]} />

            {/* 1. መግቢያ (Intro / Home) */}
            <Pressable
              onPress={() => {
                setMenuVisible(false);
                setIntroModalVisible(true);
              }}
              style={styles.menuItemRow}
            >
              <Text style={styles.menuItemIcon}>🏠</Text>
              <View style={styles.menuItemTextGroup}>
                <Text style={[styles.menuItemTitle, { color: theme.detailTitleText }]}>መግቢያ</Text>
                <Text style={[styles.menuItemSub, { color: theme.sectionSubtitle }]}>የአፕሊኬሽኑ መግቢያና አጠቃቀም</Text>
              </View>
              <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>›</Text>
            </Pressable>

            {/* 2. ስለ እኛ (About Us - Sunday School Vision & Mission) */}
            <Pressable
              onPress={() => {
                setMenuVisible(false);
                setAboutModalVisible(true);
              }}
              style={styles.menuItemRow}
            >
              <Text style={styles.menuItemIcon}>ℹ️</Text>
              <View style={styles.menuItemTextGroup}>
                <Text style={[styles.menuItemTitle, { color: theme.detailTitleText }]}>ስለ እኛ</Text>
                <Text style={[styles.menuItemSub, { color: theme.sectionSubtitle }]}>የሰንበት ትምህርት ቤቱ ራዕይና ተልዕኮ</Text>
              </View>
              <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>›</Text>
            </Pressable>

            {/* 3. ለማገዝ (Support / Donate) */}
            <Pressable
              onPress={() => {
                setMenuVisible(false);
                setSupportModalVisible(true);
              }}
              style={styles.menuItemRow}
            >
              <Text style={styles.menuItemIcon}>🎁</Text>
              <View style={styles.menuItemTextGroup}>
                <Text style={[styles.menuItemTitle, { color: theme.detailTitleText }]}>ለማገዝ</Text>
                <Text style={[styles.menuItemSub, { color: theme.sectionSubtitle }]}>ሰንበት ት/ቤቱንና አገልግሎቱን ለማገዝ</Text>
              </View>
              <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>›</Text>
            </Pressable>

            {/* 4. አግኙን (Contact Us & Social Media) */}
            <Pressable
              onPress={() => {
                setMenuVisible(false);
                setContactModalVisible(true);
              }}
              style={styles.menuItemRow}
            >
              <Text style={styles.menuItemIcon}>🌐</Text>
              <View style={styles.menuItemTextGroup}>
                <Text style={[styles.menuItemTitle, { color: theme.detailTitleText }]}>አግኙን</Text>
                <Text style={[styles.menuItemSub, { color: theme.sectionSubtitle }]}>የሰንበት ት/ቤቱ ድረ-ገፅና ማኅበራዊ ሚዲያዎች</Text>
              </View>
              <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>›</Text>
            </Pressable>

            {/* 5. ስለ አዘጋጁ (About Developer) */}
            <Pressable
              onPress={() => {
                setMenuVisible(false);
                setDeveloperModalVisible(true);
              }}
              style={styles.menuItemRow}
            >
              <Text style={styles.menuItemIcon}>👤</Text>
              <View style={styles.menuItemTextGroup}>
                <Text style={[styles.menuItemTitle, { color: theme.detailTitleText }]}>ስለ አዘጋጁ</Text>
                <Text style={[styles.menuItemSub, { color: theme.sectionSubtitle }]}>የአፕሊኬሽኑ አዘጋጅ መረጃ</Text>
              </View>
              <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>›</Text>
            </Pressable>

            {/* 6. አፕዴት አረጋግጥ (Check Updates) */}
            <Pressable
              onPress={() => {
                setMenuVisible(false);
                checkAppUpdateManual();
              }}
              style={styles.menuItemRow}
            >
              <Text style={styles.menuItemIcon}>🔄</Text>
              <View style={styles.menuItemTextGroup}>
                <Text style={[styles.menuItemTitle, { color: theme.detailTitleText }]}>አፕዴት አረጋግጥ (Check Updates)</Text>
                <Text style={[styles.menuItemSub, { color: theme.sectionSubtitle }]}>አዳዲስ መዝሙራትና ማስተካከያዎችን ይፈትሹ</Text>
              </View>
              <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>›</Text>
            </Pressable>

            <Pressable
              onPress={() => setMenuVisible(false)}
              style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 14 }]}
            >
              <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>ዝጋ</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>

      {/* PAGE 1: 100% FULL-SCREEN INTRO / HOME MODAL (መግቢያ) */}
      <Modal
        animationType="slide"
        visible={introModalVisible}
        onRequestClose={() => setIntroModalVisible(false)}
      >
        <SafeAreaView style={[styles.fullScreenArea, { backgroundColor: theme.safeAreaBg }]}>
          <StatusBar style={isDarkMode ? 'light' : 'dark'} />

          <View style={[styles.fullNavTop, { borderBottomColor: theme.cardDividerBg }]}>
            <Pressable
              onPress={() => setIntroModalVisible(false)}
              style={[styles.backNavBtn, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
            >
              <Text style={[styles.backNavBtnText, { color: theme.topBarText }]}>← ተመለስ</Text>
            </Pressable>

            <View style={styles.fullNavTitleGroup}>
              <Text style={[styles.fullNavNumber, { color: theme.topBarText }]}>
                🏠 መግቢያ (Introduction)
              </Text>
            </View>

            <View style={{ width: 60 }} />
          </View>

          <ScrollView contentContainerStyle={styles.fullScreenContentContainer} showsVerticalScrollIndicator={true}>
            <View style={styles.aboutHeaderRow}>
              <Image
                source={require('./assets/church-logo.png')}
                style={styles.aboutLogo}
                resizeMode="contain"
              />
              <View style={styles.aboutHeaderText}>
                <Text style={[styles.aboutAppTitle, { color: theme.detailTitleText }]}>ፍሬ-ሃይማኖት መዝሙር ደብተር</Text>
                <Text style={[styles.aboutAppSub, { color: theme.sectionSubtitle }]}>
                  የመከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል ፍሬ-ሃይማኖት ሰንበት ት/ቤት
                </Text>
              </View>
            </View>

            <View style={[styles.detailDivider, { backgroundColor: theme.cardDividerBg, marginVertical: 14 }]} />

            {/* 1. መዝሙርና ዜማ */}
            <View style={[styles.aboutCardBox, { backgroundColor: theme.cardAccentBg }]}>
              <Text style={[styles.aboutCardTitle, { color: theme.eyebrowText }]}>
                📖 መዝሙር እና ዜማ
              </Text>
              <Text style={[styles.aboutCardBody, { color: theme.stanzaText, fontSize: 13, lineHeight: 22 }]}>
                መዝሙር “ዘመረ” “አመሰገነ” ካለው የግእዝ ግሥ የወጣ ሲሆን ትርጉሙም “ምስጋና” ማለት ነው፡፡ በሌላ አገላለጽ መዝሙር የንባብ ቃላት ስልት ባለውና ልብን በሚመስጥ ቃና ተቀነባብሮ ከጉሮሮ በሚወጣ ድምጽ ወይም ዜማ የሚቀርብ ነው፡፡ ዜማ ማለት ደግሞ ስልታዊና ቀመራዊ በሆነ ቅላጼ ተዋህዶ የሚሰማ ልዩ ስሜትና ተመስጦ ሊሰጥ በሚችል መልኩ የተቀነባበረ ጩኸታዊ ድምፅ ነው፡፡ በዚህም የባህርይ አምላክ ልዑል እግዚአብሔር በሰማይና በምድር የሚመሰገንበት ዐብይ የጸሎት ክፍል ሆኖ ያገለግላል፡፡
              </Text>
            </View>

            {/* 2. መጽሐፍ ቅዱሳዊ መሠረት */}
            <View style={[styles.aboutCardBox, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, marginTop: 12 }]}>
              <Text style={[styles.aboutCardTitle, { color: theme.eyebrowText }]}>
                📜 የመዝሙር መጽሐፍ ቅዱሳዊ መሠረት
              </Text>
              <Text style={[styles.aboutCardBody, { color: theme.stanzaText, fontSize: 13, lineHeight: 22 }]}>
                መዝሙር ለእግዚአብሔር የሚቀርብ የምሥጋና መስዋዕት መሆኑን በሚከተሉት መጽሐፍ ቅዱሳዊ ጥቅሶች እንረዳለን፦{'\n'}
                • “ለአንተ የምሥጋና መሥዋዕትን እሰዋለሁ፡፡” (መዝ 115÷8)፤{'\n'}
                • “ኃጢአትን ሁሉ አስወግድ በቸርነትም ተቀበለን በወይፈንም ፈንታ የከንፈራችንን ፍሬ እንሰጣለን” (ሆሴ 14÷2) - ይህም የከንፈር ፍሬ ምሥጋና ነው፡፡{'\n'}
                • “እንግዲህ ዘወትር ለእግዚአብሔር የምስጋናን መስዋዕት ማለት ለስሙ የሚመሰክሩ የከንፈሮችን ፍሬ ለእርሱ እናቅርብለት፡፡” (ዕብ 13÷15) በማለት መዝሙር /ምስጋና/ ለእግዚአብሔር የሚቀርብ መሥዋዕት መሆኑን ይገልፃል (ቆላ 3÷16፣ መዝ 49÷14)።
              </Text>
            </View>

            {/* 3. አምላካዊ ምስጋናና የመላእክት አገልግሎት */}
            <View style={[styles.aboutCardBox, { backgroundColor: theme.cardAccentBg, marginTop: 12 }]}>
              <Text style={[styles.aboutCardTitle, { color: theme.eyebrowText }]}>
                🕊️ የመላእክትና የሰው ልጅ ምስጋና
              </Text>
              <Text style={[styles.aboutCardBody, { color: theme.stanzaText, fontSize: 13, lineHeight: 22 }]}>
                ለዘመኑ ጥንት የሌለው ልዑል እግዚአብሔር በማይመረመር ሕልውና ባሕርይ ባሕርዩን ሲያመሰግነው ነበር፡፡ “ፍጥረትን ሁሉ ከመፍጠሬ በፊት ምስጋናዬ ከእኔ ጋር ነው፡፡” (ቀለሚንጦስ) “ፍጥረትን ሁሉ ሳይፈጥር የአብ የወልድ የመንፈስ ቅዱስ ምስጋና አልተቋረጠም፡፡” (ሠለስቱ ምዕት) ጌታችንም “አሁንም አባት ሆይ ዓለም ሳይፈጠር ከአንተ ዘንድ በነበረኝ ክብር አንተ በራስህ አክብረኝ፡፡” ብሏል (ዮሐ 17÷5)።{'\n\n'}
                የመዝሙር አገልግሎት የተጀመረው በቅዱሳን መላእክት ነው፡፡ የመላእክት መፈጠር ለምስጋና ነውና፡፡ በዕለተ እሑድ በቀዳማይ ሰዓተ መዓልት ልዑል እግዚአብሔር ብርሃን ይሁን በማለት ብርሃን በስተ ምሥራቅ ሲጎርፍ መላእክት በአንድ ቃል «ቅዱስ ቅዱስ ቅዱስ እግዚአብሔር» ብለው ምስጋና ጀመሩ፡፡ በመላእክት የተጀመረውን መዝሙር የሰው ልጅ ከዓለመ መላእክት ተምሯል፡፡ ለዚህም ነው በመዝሙር 77÷25 ላይ “የመላእክትን እንጀራ ሰው በላ” ተብሎ የተጻፈው፤ የመላእክት እንጀራ የተባለው ምስጋና ነውና (ኢሳ 6÷2-3፣ ራዕ 4÷8፣ ኢዮ 38÷6)።
              </Text>
            </View>

            {/* 4. የኢትዮጵያ ቤተ ክርስቲያን የዜማ ታሪክ */}
            <View style={[styles.aboutCardBox, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, marginTop: 12 }]}>
              <Text style={[styles.aboutCardTitle, { color: theme.eyebrowText }]}>
                🇪🇹 የኢትዮጵያ ቤተ ክርስቲያን የዜማ ታሪክ
              </Text>
              <Text style={[styles.aboutCardBody, { color: theme.stanzaText, fontSize: 13, lineHeight: 22 }]}>
                የኢትዮጵያ ሰዎች ከጥንት ጀምሮ ከአምልኮተ እግዚአብሔር የተለዩበት ጊዜ የለም፡፡ ኦሪት ገና ወደ ኢትዮጵያ ከመግባቱ በፊት ስብሐተ እግዚአብሔር፣ አምልኮተ እግዚአብሔር፣ ፈሪሀ እግዚአብሔር ከሕዝቡ ዘንድ አብሮ ነበረ፡፡ በቀዳማዊ ምኒልክ ዘመን ታቦተ ጽዮንን ሌዋውያን ሲያመጡ የኦሪት መጻሕፍት ከአይሁድ ንባባዊ ዜማ ጋር አብረው መጥተዋል፡፡ ከዜማ መሣሪያዎች መካከል ከበሮ፣ ጽናጽል፣ መለከት፣ መሰንቆ፣ በገና የዚያን ጊዜ የነበረው ቅሪት ነው፡፡{'\n\n'}
                በ6ኛው መቶ ክፍለ ዘመን ግን እግዚአብሔር የኢትዮጵያ ሕዝብ አምልኮተ እግዚአብሔር በመላእክት ጣዕመ ዜማ እንዲታጀብ በመፈለጉ ከአክሱም ጽዮን ካህናተ ደብተራ መካከል ቅዱስ ያሬድን ለሰማያዊ የመላእክት ጣዕመ ዜማ መረጠ፡፡ በአጠቃላይ መዝሙር ከእግዚአብሔር የተሰጠ ጸጋ በመሆኑ ታላቅ መንፈሳዊ ኃይል ያለው፣ በግል ወይም በማኅበር የሚቀርብ ጸሎት፣ ውዳሴ ወይም ምስጋና ነው፡፡
              </Text>
            </View>

            <Pressable
              onPress={() => setIntroModalVisible(false)}
              style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 24, paddingVertical: 14 }]}
            >
              <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>
                ← ወደ ዋናው ማውጫ ተመለስ
              </Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* PAGE 2: 100% FULL-SCREEN ABOUT US MODAL (ስለ እኛ - SUNDAY SCHOOL VISION & MISSION) */}
      <Modal
        animationType="slide"
        visible={aboutModalVisible}
        onRequestClose={() => setAboutModalVisible(false)}
      >
        <SafeAreaView style={[styles.fullScreenArea, { backgroundColor: theme.safeAreaBg }]}>
          <StatusBar style={isDarkMode ? 'light' : 'dark'} />

          <View style={[styles.fullNavTop, { borderBottomColor: theme.cardDividerBg }]}>
            <Pressable
              onPress={() => setAboutModalVisible(false)}
              style={[styles.backNavBtn, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
            >
              <Text style={[styles.backNavBtnText, { color: theme.topBarText }]}>← ተመለስ</Text>
            </Pressable>

            <View style={styles.fullNavTitleGroup}>
              <Text style={[styles.fullNavNumber, { color: theme.topBarText }]}>
                ℹ️ ስለ እኛ (About Us)
              </Text>
            </View>

            <View style={{ width: 60 }} />
          </View>

          <ScrollView contentContainerStyle={styles.fullScreenContentContainer} showsVerticalScrollIndicator={true}>
            <View style={styles.aboutHeaderRow}>
              <Image
                source={require('./assets/church-logo.png')}
                style={styles.aboutLogo}
                resizeMode="contain"
              />
              <View style={styles.aboutHeaderText}>
                <Text style={[styles.aboutAppTitle, { color: theme.detailTitleText }]}>ፍሬ-ሃይማኖት ሰንበት ት/ቤት</Text>
                <Text style={[styles.aboutAppSub, { color: theme.sectionSubtitle }]}>
                  የመከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል
                </Text>
                <Text style={[styles.aboutVersion, { color: theme.eyebrowText }]}>ስሪት (Version) 1.0.0</Text>
              </View>
            </View>

            <View style={[styles.detailDivider, { backgroundColor: theme.cardDividerBg, marginVertical: 14 }]} />

            {/* 👁️ ራዕይ (Vision) */}
            <View style={[styles.aboutCardBox, { backgroundColor: theme.cardAccentBg }]}>
              <Text style={[styles.aboutCardTitle, { color: theme.eyebrowText }]}>
                👁️ ራዕይ (Vision)
              </Text>
              <Text style={[styles.aboutCardBody, { color: theme.stanzaText, fontSize: 13, lineHeight: 22 }]}>
                «በኢትዮጵያ እና በዓለም የሚገኙ የኦርቶዶክስ ተዋሕዶ ምዕመናንን፣ በተለይም ህፃናት፣ ወጣቶች እና ጎልማሶች በትክክለኛ የኦርቶዶክስ ተዋሕዶ እምነት፣ ሥነ-ምግባር እና መንፈሳዊ ሕይወት የታነጹ፣ በመንፈሳዊ እውቀትም የበለጸጉ፣ በቤተ ክርስቲያን አገልግሎት በንቃት የሚሳተፉ እና ለሀገርና ለህብረተሰብ አርአያ የሚሆኑ ዜጎችን ማፍራት።»
              </Text>
            </View>

            {/* 🎯 ተልዕኮ (Mission) */}
            <View style={[styles.aboutCardBox, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, marginTop: 14 }]}>
              <Text style={[styles.aboutCardTitle, { color: theme.eyebrowText }]}>
                🎯 ተልዕኮ (Mission)
              </Text>
              <Text style={[styles.aboutCardBody, { color: theme.stanzaText, fontSize: 13, lineHeight: 22 }]}>
                «የኢትዮጵያ ኦርቶዶክስ ተዋሕዶ ቤተ ክርስቲያን ተተኪ ትውልድ የሆኑ የሰንበት ት/ቤት አባላትን በተደራጀ መዋቅራዊ አንድነት፣ ወጥ በሆነ የትምህርት ሥርዓትና ግብዓት በማስተማር፣ የአገልጋዮችን አቅም በማሳደግ፣ ዘመኑን በዋጀ አሠራር በመዘርጋት፣ በተቀደሰ ሕይወት ቤተ ክርስቲያንን እና ሀገርን በሁለንተናዊ መልኩ የሚያገለግሉና የሚጠብቁ አገልጋዮችን ማፍራትና ማሰማራት።»
              </Text>
            </View>

            <Pressable
              onPress={() => setAboutModalVisible(false)}
              style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 24, paddingVertical: 14 }]}
            >
              <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>
                ← ወደ ዋናው ማውጫ ተመለስ
              </Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* PAGE 5: 100% FULL-SCREEN ABOUT DEVELOPER MODAL (ስለ አዘጋጁ - 100% SEPARATED!) */}
      <Modal
        animationType="slide"
        visible={developerModalVisible}
        onRequestClose={() => setDeveloperModalVisible(false)}
      >
        <SafeAreaView style={[styles.fullScreenArea, { backgroundColor: theme.safeAreaBg }]}>
          <StatusBar style={isDarkMode ? 'light' : 'dark'} />

          <View style={[styles.fullNavTop, { borderBottomColor: theme.cardDividerBg }]}>
            <Pressable
              onPress={() => setDeveloperModalVisible(false)}
              style={[styles.backNavBtn, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
            >
              <Text style={[styles.backNavBtnText, { color: theme.topBarText }]}>← ተመለስ</Text>
            </Pressable>

            <View style={styles.fullNavTitleGroup}>
              <Text style={[styles.fullNavNumber, { color: theme.topBarText }]}>
                👤 ስለ አዘጋጁ (Developer Info)
              </Text>
            </View>

            <View style={{ width: 60 }} />
          </View>

          <ScrollView contentContainerStyle={[styles.fullScreenContentContainer, { paddingTop: 10 }]}>
            {/* Dedicated Developer Profile Photo Card (High-End & Attractive) */}
            <View style={[styles.aboutCardBox, { backgroundColor: theme.cardAccentBg, alignItems: 'center', paddingVertical: 16, paddingHorizontal: 16, borderWidth: 1.5, borderColor: '#E5C47F' }]}>
              <View style={[styles.developerAvatarRing, { width: 84, height: 84, borderRadius: 42, borderWidth: 3, borderColor: '#E5C47F', backgroundColor: '#FFFFFF', elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } }]}>
                <Image
                  source={require('./assets/developer.jpg')}
                  style={{ width: 78, height: 78, borderRadius: 39 }}
                  resizeMode="cover"
                />
              </View>
              <Text style={[styles.developerNameTitle, { color: theme.detailTitleText, fontSize: 17, fontWeight: '900', marginTop: 10, textAlign: 'center' }]}>
                ✨ ዘማሪ ደረጄ እጅጉ
              </Text>
              <Text style={[styles.developerRoleSub, { color: theme.eyebrowText, fontSize: 11, fontWeight: '700', marginTop: 3, textAlign: 'center', lineHeight: 16 }]}>
                የመከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል ፍሬ-ሃይማኖት ሰንበት ት/ቤት አዘጋጅ
              </Text>
            </View>

            {/* Developer Contact Cards (Compact) */}
            <View style={{ gap: 6, marginTop: 8 }}>
              <Pressable
                onPress={openPhone}
                style={[styles.contactCard, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, paddingVertical: 8, paddingHorizontal: 12 }]}
              >
                <Text style={{ fontSize: 16 }}>📞</Text>
                <View style={{ marginLeft: 8, flex: 1 }}>
                  <Text style={[styles.contactLabel, { color: theme.sectionSubtitle, fontSize: 10 }]}>ስልክ ቁጥር</Text>
                  <Text style={[styles.contactValue, { color: theme.detailTitleText, fontSize: 13 }]}>0923704897</Text>
                </View>
                <Text style={[styles.contactActionArrow, { color: theme.eyebrowText, fontSize: 11 }]}>ደውል ›</Text>
              </Pressable>

              <Pressable
                onPress={openEmail}
                style={[styles.contactCard, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, paddingVertical: 8, paddingHorizontal: 12 }]}
              >
                <Text style={{ fontSize: 16 }}>✉️</Text>
                <View style={{ marginLeft: 8, flex: 1 }}>
                  <Text style={[styles.contactLabel, { color: theme.sectionSubtitle, fontSize: 10 }]}>ኢሜይል (Email)</Text>
                  <Text style={[styles.contactValue, { color: theme.detailTitleText, fontSize: 13 }]}>handipc12@gmail.com</Text>
                </View>
                <Text style={[styles.contactActionArrow, { color: theme.eyebrowText, fontSize: 11 }]}>ላክ ›</Text>
              </Pressable>

              <Pressable
                onPress={openTelegram}
                style={[styles.contactCard, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, paddingVertical: 8, paddingHorizontal: 12 }]}
              >
                <Text style={{ fontSize: 16 }}>✈️</Text>
                <View style={{ marginLeft: 8, flex: 1 }}>
                  <Text style={[styles.contactLabel, { color: theme.sectionSubtitle, fontSize: 10 }]}>ቴሌግራም (Telegram)</Text>
                  <Text style={[styles.contactValue, { color: theme.detailTitleText, fontSize: 13 }]}>@handi_z_mikahel</Text>
                </View>
                <Text style={[styles.contactActionArrow, { color: theme.eyebrowText, fontSize: 11 }]}>ክፈት ›</Text>
              </Pressable>
            </View>

            {/* Systems Built By Him (Prominent & Immediately Visible with High-Quality Icon Badges) */}
            <View style={[styles.systemsCardBox, { backgroundColor: theme.cardAccentBg, borderColor: theme.eyebrowText, marginTop: 10, padding: 12 }]}>
              <Text style={[styles.systemsTitle, { color: theme.eyebrowText, fontSize: 13, fontWeight: '800' }]}>
                🌐 ከዚህ በፊት የሠሯቸው ሲስተሞች (Previous Works)
              </Text>
              <Text style={[styles.systemsSub, { color: theme.stanzaText, fontSize: 11, marginTop: 2, marginBottom: 8 }]}>
                በአዘጋጁ ከዚህ ቀደም የተሰሩ ሲስተሞችንና ድረ-ገጾችን ለመጎብኘት ይጫኑ፦
              </Text>

              <Pressable
                onPress={openWebsite}
                style={[styles.websiteBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 6, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 12 }]}
              >
                <View style={[styles.brandIconBadge, { backgroundColor: '#123C32', borderWidth: 1.5, borderColor: '#E5C47F', width: 32, height: 32, borderRadius: 16 }]}>
                  <Text style={{ fontSize: 14 }}>🌐</Text>
                </View>
                <Text style={[styles.websiteBtnText, { color: theme.closeFooterBtnText, flex: 1 }]}>
                  frehaymanot.com ድረ-ገፅ ›
                </Text>
              </Pressable>

              <Pressable
                onPress={openAhriWb}
                style={[styles.websiteBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 6, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 12 }]}
              >
                <View style={[styles.brandIconBadge, { backgroundColor: '#102238', borderWidth: 1.5, borderColor: '#64B5F6', width: 32, height: 32, borderRadius: 16 }]}>
                  <Text style={{ fontSize: 14 }}>🏢</Text>
                </View>
                <Text style={[styles.websiteBtnText, { color: theme.closeFooterBtnText, flex: 1 }]}>
                  wb.ahri.gov.et ሲስተም ›
                </Text>
              </Pressable>

              <Pressable
                onPress={openAhriItHelp}
                style={[styles.websiteBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 6, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 12 }]}
              >
                <View style={[styles.brandIconBadge, { backgroundColor: '#3D2A08', borderWidth: 1.5, borderColor: '#E5C47F', width: 32, height: 32, borderRadius: 16 }]}>
                  <Text style={{ fontSize: 14 }}>🛠️</Text>
                </View>
                <Text style={[styles.websiteBtnText, { color: theme.closeFooterBtnText, flex: 1 }]}>
                  ithelp.ahri.gov.et (🔒 የውስጥ/Intranet) ›
                </Text>
              </Pressable>

              <Pressable
                onPress={openAhriId}
                style={[styles.websiteBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 6, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 12 }]}
              >
                <View style={[styles.brandIconBadge, { backgroundColor: '#4A121A', borderWidth: 1.5, borderColor: '#E5C47F', width: 32, height: 32, borderRadius: 16 }]}>
                  <Text style={{ fontSize: 14 }}>🆔</Text>
                </View>
                <Text style={[styles.websiteBtnText, { color: theme.closeFooterBtnText, flex: 1 }]}>
                  id.ahri.gov.et ሲስተም ›
                </Text>
              </Pressable>
            </View>

            {/* Admin Secret Lock & Broadcast Center */}
            {!isAdminUnlocked ? (
              <View style={[styles.systemsCardBox, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, marginTop: 10, padding: 12 }]}>
                <Text style={[styles.systemsTitle, { color: theme.sectionSubtitle, fontSize: 11, fontWeight: '700' }]}>
                  🔒 የአዘጋጅ አድሚን መግቢያ (Admin Portal)
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' }}>
                  <TextInput
                    value={adminPasscodeInput}
                    onChangeText={setAdminPasscodeInput}
                    placeholder="የሚስጥር ይለፍ ቃል ያስገቡ..."
                    placeholderTextColor={isDarkMode ? '#6A8275' : '#999999'}
                    secureTextEntry
                    autoCapitalize="none"
                    style={[styles.noteTextInput, { flex: 1, backgroundColor: theme.modalBg, color: theme.searchBoxText, borderColor: theme.searchBoxBorder, minHeight: 40, paddingVertical: 8, fontSize: 12 }]}
                  />
                  <Pressable
                    onPress={handleAdminUnlock}
                    style={[styles.websiteBtn, { backgroundColor: theme.closeFooterBtnBg, paddingVertical: 8, paddingHorizontal: 14, marginTop: 0 }]}
                  >
                    <Text style={{ color: theme.closeFooterBtnText, fontSize: 12, fontWeight: '800' }}>ክፈት 🔓</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={[styles.systemsCardBox, { backgroundColor: theme.cardAccentBg, borderColor: '#E5C47F', marginTop: 10, padding: 12 }]}>
                <Text style={[styles.systemsTitle, { color: '#E5C47F', fontSize: 13, fontWeight: '800' }]}>
                  📢 የአዘጋጁ ፈጣን ማስታወቂያ መላኪያ (Admin Broadcast)
                </Text>
                <Text style={[styles.systemsSub, { color: theme.stanzaText, fontSize: 11, marginTop: 2, marginBottom: 8 }]}>
                  ለተጠቃሚዎች ማስታወቂያ ወይም ዕለታዊ መንፈሳዊ መልእክት ለመላክ እዚህ ይጻፉ፦
                </Text>
                <TextInput
                  value={adminMessageInput}
                  onChangeText={setAdminMessageInput}
                  placeholder="ማስታወቂያዎን እዚህ ይጻፉ..."
                  placeholderTextColor={isDarkMode ? '#6A8275' : '#999999'}
                  multiline
                  style={[styles.noteTextInput, { backgroundColor: theme.searchBoxBg, color: theme.searchBoxText, borderColor: theme.searchBoxBorder, minHeight: 65, fontSize: 13 }]}
                />
                <Pressable
                  onPress={sendAdminBroadcastMessage}
                  style={[styles.websiteBtn, { backgroundColor: '#E5C47F', marginTop: 8, paddingVertical: 10 }]}
                >
                  <Text style={{ color: '#0F1411', fontSize: 12, fontWeight: '900' }}>
                    📡 ለተጠቃሚዎች በሙሉ ላክ (Broadcast Message) ›
                  </Text>
                </Pressable>
              </View>
            )}

            <Pressable
              onPress={() => setDeveloperModalVisible(false)}
              style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 14, paddingVertical: 12 }]}
            >
              <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>
                ← ወደ ዋናው ማውጫ ተመለስ
              </Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* PAGE 3: 100% FULL-SCREEN SUPPORT / DONATE MODAL (ለማገዝ) */}
      <Modal
        animationType="slide"
        visible={supportModalVisible}
        onRequestClose={() => setSupportModalVisible(false)}
      >
        <SafeAreaView style={[styles.fullScreenArea, { backgroundColor: theme.safeAreaBg }]}>
          <StatusBar style={isDarkMode ? 'light' : 'dark'} />

          <View style={[styles.fullNavTop, { borderBottomColor: theme.cardDividerBg }]}>
            <Pressable
              onPress={() => setSupportModalVisible(false)}
              style={[styles.backNavBtn, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
            >
              <Text style={[styles.backNavBtnText, { color: theme.topBarText }]}>← ተመለስ</Text>
            </Pressable>

            <View style={styles.fullNavTitleGroup}>
              <Text style={[styles.fullNavNumber, { color: theme.topBarText }]}>
                🎁 ለማገዝ (Support & Donate)
              </Text>
            </View>

            <View style={{ width: 60 }} />
          </View>

          <ScrollView contentContainerStyle={styles.fullScreenContentContainer} showsVerticalScrollIndicator={true}>
            <View style={styles.aboutHeaderRow}>
              <Image
                source={require('./assets/church-logo.png')}
                style={styles.aboutLogo}
                resizeMode="contain"
              />
              <View style={styles.aboutHeaderText}>
                <Text style={[styles.aboutAppTitle, { color: theme.detailTitleText }]}>ፍሬ-ሃይማኖት መዝሙር ደብተር</Text>
                <Text style={[styles.aboutAppSub, { color: theme.sectionSubtitle }]}>
                  የመከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል ፍሬ-ሃይማኖት ሰንበት ት/ቤት
                </Text>
              </View>
            </View>

            <View style={[styles.detailDivider, { backgroundColor: theme.cardDividerBg, marginVertical: 14 }]} />

            <View style={[styles.aboutCardBox, { backgroundColor: theme.cardAccentBg }]}>
              <Text style={[styles.aboutCardTitle, { color: theme.eyebrowText }]}>
                🎁 ሰንበት ትምህርት ቤቱን እና አገልግሎቱን ለማገዝ
              </Text>
              <Text style={[styles.aboutCardBody, { color: theme.stanzaText }]}>
                የመከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል ፍሬ-ሃይማኖት ሰንበት ት/ቤት ወንጌልን ለማስፋፋት፣ መዝሙራትን ለማዘጋጀትና የልማት ሥራዎችን ለማከናወን የሚያደርገውን ጉዞ በገንዘብዎና በጸሎትዎ ማገዝ ይችላሉ።
              </Text>
            </View>

            {/* Commercial Bank of Ethiopia (CBE) Bank Account Card */}
            <View style={[styles.systemsCardBox, { backgroundColor: theme.cardAccentBg, borderColor: theme.eyebrowText }]}>
              <Text style={[styles.systemsTitle, { color: theme.eyebrowText }]}>
                🏦 የኢትዮጵያ ንግድ ባንክ (CBE)
              </Text>
              <Text style={[styles.developerNameTitle, { color: theme.detailTitleText, marginTop: 8 }]}>
                የሂሳብ ስም፦ በርናባስ ወርቁ እና ረዴት ፀጋዬ
              </Text>

              <View style={[styles.feedbackNoticePill, { backgroundColor: theme.searchBoxBg, padding: 12, borderRadius: 12, marginTop: 8 }]}>
                <Text style={[styles.contactLabel, { color: theme.sectionSubtitle }]}>የባንክ ሂሳብ ቁጥር (Account No.)</Text>
                <Text style={[styles.contactValue, { color: theme.detailTitleText, fontSize: 18, fontWeight: '800', marginTop: 2 }]}>
                  1000807914735
                </Text>
              </View>

              <Pressable
                onPress={() => Alert.alert('የባንክ ሂሳብ ቁጥር', '1000807914735\nበርናባስ ወርቁ እና ረዴት ፀጋዬ (የኢትዮጵያ ንግድ ባንክ)')}
                style={[styles.websiteBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 12 }]}
              >
                <Text style={styles.websiteBtnIcon}>📋</Text>
                <Text style={[styles.websiteBtnText, { color: theme.closeFooterBtnText }]}>
                  የባንክ ሂሳብ ቁጥሩን ይመልከቱ ›
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => setSupportModalVisible(false)}
              style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 24, paddingVertical: 14 }]}
            >
              <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>
                ← ወደ ዋናው ማውጫ ተመለስ
              </Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* PAGE 4: 100% FULL-SCREEN CONTACT US & SOCIAL MEDIA MODAL (አግኙን) */}
      <Modal
        animationType="slide"
        visible={contactModalVisible}
        onRequestClose={() => setContactModalVisible(false)}
      >
        <SafeAreaView style={[styles.fullScreenArea, { backgroundColor: theme.safeAreaBg }]}>
          <StatusBar style={isDarkMode ? 'light' : 'dark'} />

          <View style={[styles.fullNavTop, { borderBottomColor: theme.cardDividerBg }]}>
            <Pressable
              onPress={() => setContactModalVisible(false)}
              style={[styles.backNavBtn, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
            >
              <Text style={[styles.backNavBtnText, { color: theme.topBarText }]}>← ተመለስ</Text>
            </Pressable>

            <View style={styles.fullNavTitleGroup}>
              <Text style={[styles.fullNavNumber, { color: theme.topBarText }]}>
                🌐 አግኙን (Contact Us & Social Media)
              </Text>
            </View>

            <View style={{ width: 60 }} />
          </View>

          <ScrollView contentContainerStyle={styles.fullScreenContentContainer} showsVerticalScrollIndicator={true}>
            <View style={styles.aboutHeaderRow}>
              <Image
                source={require('./assets/church-logo.png')}
                style={styles.aboutLogo}
                resizeMode="contain"
              />
              <View style={styles.aboutHeaderText}>
                <Text style={[styles.aboutAppTitle, { color: theme.detailTitleText }]}>ፍሬ-ሃይማኖት መዝሙር ደብተር</Text>
                <Text style={[styles.aboutAppSub, { color: theme.sectionSubtitle }]}>
                  የመከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል ፍሬ-ሃይማኖት ሰንበት ት/ቤት
                </Text>
              </View>
            </View>

            <View style={[styles.detailDivider, { backgroundColor: theme.cardDividerBg, marginVertical: 14 }]} />

            <View style={[styles.aboutCardBox, { backgroundColor: theme.cardAccentBg }]}>
              <Text style={[styles.aboutCardTitle, { color: theme.eyebrowText }]}>
                🌐 ኦፊሴላዊ ድረ-ገፅና ማኅበራዊ ሚዲያዎች
              </Text>
              <Text style={[styles.aboutCardBody, { color: theme.stanzaText }]}>
                የመከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል ፍሬ-ሃይማኖት ሰንበት ት/ቤት ኦፊሴላዊ ድረ-ገፅና የማኅበራዊ ሚዲያ ገጾችን ይጎብኙ፦
              </Text>
            </View>

            {/* Social Links List with High-Quality Brand Icon Badges */}
            <View style={styles.contactList}>
              {/* 1. Website */}
              <Pressable
                onPress={openWebsite}
                style={[styles.contactCard, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
              >
                <View style={[styles.brandIconBadge, { backgroundColor: '#123C32', borderWidth: 1.5, borderColor: '#E5C47F' }]}>
                  <Text style={styles.brandIconText}>🌐</Text>
                </View>
                <View style={styles.contactCopy}>
                  <Text style={[styles.contactLabel, { color: theme.sectionSubtitle }]}>ኦፊሴላዊ ድረ-ገፅ (Website)</Text>
                  <Text style={[styles.contactValue, { color: theme.detailTitleText }]}>frehaymanot.com</Text>
                </View>
                <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>ክፈት ›</Text>
              </Pressable>

              {/* 2. Telegram Channel */}
              <Pressable
                onPress={openTelegramChannel}
                style={[styles.contactCard, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
              >
                <View style={[styles.brandIconBadge, { backgroundColor: '#0088cc' }]}>
                  <Text style={styles.brandIconText}>✈️</Text>
                </View>
                <View style={styles.contactCopy}>
                  <Text style={[styles.contactLabel, { color: theme.sectionSubtitle }]}>ቴሌግራም ቻናል (Telegram Channel)</Text>
                  <Text style={[styles.contactValue, { color: theme.detailTitleText }]}>t.me/frehaymanote</Text>
                </View>
                <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>ክፈት ›</Text>
              </Pressable>

              {/* 3. YouTube */}
              <Pressable
                onPress={openYouTube}
                style={[styles.contactCard, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
              >
                <View style={[styles.brandIconBadge, { backgroundColor: '#FF0000' }]}>
                  <Text style={styles.brandIconText}>▶️</Text>
                </View>
                <View style={styles.contactCopy}>
                  <Text style={[styles.contactLabel, { color: theme.sectionSubtitle }]}>ዩቲዩብ ቻናል (YouTube Channel)</Text>
                  <Text style={[styles.contactValue, { color: theme.detailTitleText }]}>@frehaymanot12</Text>
                </View>
                <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>ክፈት ›</Text>
              </Pressable>

              {/* 4. TikTok */}
              <Pressable
                onPress={openTikTok}
                style={[styles.contactCard, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
              >
                <View style={[styles.brandIconBadge, { backgroundColor: '#000000', borderWidth: 1.5, borderColor: '#EE1D52' }]}>
                  <Text style={styles.brandIconText}>🎵</Text>
                </View>
                <View style={styles.contactCopy}>
                  <Text style={[styles.contactLabel, { color: theme.sectionSubtitle }]}>ቲክቶክ ገጽ (TikTok)</Text>
                  <Text style={[styles.contactValue, { color: theme.detailTitleText }]}>@yefrehaymanot</Text>
                </View>
                <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>ክፈት ›</Text>
              </Pressable>

              {/* 5. Facebook */}
              <Pressable
                onPress={openFacebook}
                style={[styles.contactCard, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
              >
                <View style={[styles.brandIconBadge, { backgroundColor: '#1877F2' }]}>
                  <Text style={styles.brandIconText}>📘</Text>
                </View>
                <View style={styles.contactCopy}>
                  <Text style={[styles.contactLabel, { color: theme.sectionSubtitle }]}>ፌስቡክ ገጽ (Facebook Page)</Text>
                  <Text style={[styles.contactValue, { color: theme.detailTitleText }]}>ፍሬ-ሃይማኖት ሰንበት ት/ቤት</Text>
                </View>
                <Text style={[styles.contactActionArrow, { color: theme.eyebrowText }]}>ክፈት ›</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => setContactModalVisible(false)}
              style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 24, paddingVertical: 14 }]}
            >
              <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>
                ← ወደ ዋናው ማውጫ ተመለስ
              </Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Quick Jump Number Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={numberModalVisible}
        onRequestClose={() => setNumberModalVisible(false)}
      >
        <SafeAreaView style={styles.modalOverlay}>
          <View style={[styles.quickModalBox, { backgroundColor: theme.modalBg }]}>
            <Text style={[styles.quickModalTitle, { color: theme.detailTitleText }]}>
              በመዝሙር ቁጥር ፈጣን ፍለጋ
            </Text>
            <Text style={[styles.quickModalSub, { color: theme.sectionSubtitle }]}>
              ከ 001 እስከ 1602 ያሰቡትን የመዝሙር ቁጥር ያስገቡ፡
            </Text>
            <TextInput
              keyboardType="number-pad"
              value={targetNumberInput}
              onChangeText={setTargetNumberInput}
              placeholder="ምሳሌ፡ 150"
              placeholderTextColor={theme.searchBoxPlaceholder}
              style={[
                styles.quickModalInput,
                { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, color: theme.searchBoxText },
              ]}
              autoFocus={true}
            />
            <View style={styles.quickModalActions}>
              <Pressable
                onPress={() => setNumberModalVisible(false)}
                style={[styles.quickModalBtnCancel, { backgroundColor: theme.countBadgeBg }]}
              >
                <Text style={[styles.quickModalBtnCancelText, { color: theme.sectionSubtitle }]}>ሰርዝ</Text>
              </Pressable>
              <Pressable onPress={handleQuickJump} style={[styles.quickModalBtnGo, { backgroundColor: theme.closeFooterBtnBg }]}>
                <Text style={[styles.quickModalBtnGoText, { color: theme.closeFooterBtnText }]}>ክፈት</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Create Collection Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={createCollectionModalVisible}
        onRequestClose={() => setCreateCollectionModalVisible(false)}
      >
        <SafeAreaView style={styles.modalOverlay}>
          <View style={[styles.quickModalBox, { backgroundColor: theme.modalBg }]}>
            <Text style={[styles.quickModalTitle, { color: theme.detailTitleText }]}>
              📁 አዲስ የመዝሙር ስብስብ ፍጠር
            </Text>
            <Text style={[styles.quickModalSub, { color: theme.sectionSubtitle }]}>
              ምሳሌ፡ የማኅሌት መዝሙሮች፣ የሠርግ መዝሙሮች፣ የዕለቱ ጸሎት...
            </Text>
            <TextInput
              value={newCollectionInput}
              onChangeText={setNewCollectionInput}
              placeholder="የስብስቡ ስም"
              placeholderTextColor={theme.searchBoxPlaceholder}
              style={[
                styles.quickModalInput,
                { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder, color: theme.searchBoxText },
              ]}
              autoFocus={true}
            />
            <View style={styles.quickModalActions}>
              <Pressable
                onPress={() => setCreateCollectionModalVisible(false)}
                style={[styles.quickModalBtnCancel, { backgroundColor: theme.countBadgeBg }]}
              >
                <Text style={[styles.quickModalBtnCancelText, { color: theme.sectionSubtitle }]}>ሰርዝ</Text>
              </Pressable>
              <Pressable onPress={createNewCollection} style={[styles.quickModalBtnGo, { backgroundColor: theme.closeFooterBtnBg }]}>
                <Text style={[styles.quickModalBtnGoText, { color: theme.closeFooterBtnText }]}>ፍጠር</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Add Hymn to Collection Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={addToCollectionModalVisible}
        onRequestClose={() => setAddToCollectionModalVisible(false)}
      >
        <SafeAreaView style={styles.modalOverlay}>
          <View style={[styles.quickModalBox, { backgroundColor: theme.modalBg }]}>
            <Text style={[styles.quickModalTitle, { color: theme.detailTitleText }]}>
              📁 ወደ ስብስብ ጨምር
            </Text>
            <Text style={[styles.quickModalSub, { color: theme.sectionSubtitle }]}>
              ይህንን መዝሙር የሚጨምሩበትን ስብስብ ይምረጡ፡
            </Text>

            <ScrollView style={{ maxHeight: 200, marginVertical: 12 }}>
              {collections.map((col) => {
                const isAdded = selectedHymn && col.hymnIds.includes(selectedHymn.id);
                return (
                  <Pressable
                    key={col.id}
                    onPress={() => selectedHymn && toggleHymnInCollection(col.id, selectedHymn.id)}
                    style={[
                      styles.contactCard,
                      {
                        backgroundColor: isAdded ? theme.cardAccentBg : theme.searchBoxBg,
                        borderColor: isAdded ? theme.eyebrowText : theme.searchBoxBorder,
                        marginBottom: 8,
                      },
                    ]}
                  >
                    <Text style={styles.contactIcon}>{isAdded ? '✅' : '📁'}</Text>
                    <View style={styles.contactCopy}>
                      <Text style={[styles.contactValue, { color: theme.detailTitleText }]}>{col.name}</Text>
                      <Text style={[styles.contactLabel, { color: theme.sectionSubtitle }]}>
                        {col.hymnIds.length} መዝሙሮች
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              onPress={() => setAddToCollectionModalVisible(false)}
              style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg }]}
            >
              <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>ጨርስ</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Share Hymn Image Card Preview Modal */}
      <Modal
        animationType="slide"
        visible={shareCardModalVisible}
        onRequestClose={() => setShareCardModalVisible(false)}
      >
        <SafeAreaView style={[styles.fullScreenArea, { backgroundColor: theme.safeAreaBg }]}>
          <StatusBar style={isDarkMode ? 'light' : 'dark'} />

          <View style={[styles.fullNavTop, { borderBottomColor: theme.cardDividerBg }]}>
            <Pressable
              onPress={() => setShareCardModalVisible(false)}
              style={[styles.backNavBtn, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
            >
              <Text style={[styles.backNavBtnText, { color: theme.topBarText }]}>← ተመለስ</Text>
            </Pressable>

            <View style={styles.fullNavTitleGroup}>
              <Text style={[styles.fullNavNumber, { color: theme.topBarText }]}>
                📸 የመዝሙር ማጋሪያ ካርድ
              </Text>
            </View>

            <View style={{ width: 60 }} />
          </View>

          {selectedHymn && (
            <ScrollView contentContainerStyle={styles.fullScreenContentContainer}>
              {(() => {
                const cardBgColor = shareCardTheme === 'emerald' ? '#0B2F23' : shareCardTheme === 'navy' ? '#102238' : '#123C32';
                const cardBorderColor = shareCardTheme === 'emerald' ? '#4CAF50' : shareCardTheme === 'navy' ? '#64B5F6' : '#E5C47F';
                return (
                  <View style={{ width: '100%' }}>
                    {/* Card Theme Selector */}
                    <View style={styles.cardThemeSelectorRow}>
                      <Text style={[styles.cardThemeLabel, { color: theme.sectionSubtitle }]}>የካርድ ገጽታ (Theme):</Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Pressable
                          onPress={() => setShareCardTheme('gold')}
                          style={[styles.cardThemeBtn, { backgroundColor: '#123C32', borderColor: shareCardTheme === 'gold' ? '#E5C47F' : 'transparent', borderWidth: 2 }]}
                        >
                          <Text style={{ color: '#E5C47F', fontSize: 11, fontWeight: '700' }}>ወርቃማ</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setShareCardTheme('emerald')}
                          style={[styles.cardThemeBtn, { backgroundColor: '#0B2F23', borderColor: shareCardTheme === 'emerald' ? '#4CAF50' : 'transparent', borderWidth: 2 }]}
                        >
                          <Text style={{ color: '#4CAF50', fontSize: 11, fontWeight: '700' }}>አረንጓዴ</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setShareCardTheme('navy')}
                          style={[styles.cardThemeBtn, { backgroundColor: '#102238', borderColor: shareCardTheme === 'navy' ? '#64B5F6' : 'transparent', borderWidth: 2 }]}
                        >
                          <Text style={{ color: '#64B5F6', fontSize: 11, fontWeight: '700' }}>ሰማያዊ</Text>
                        </Pressable>
                      </View>
                    </View>

                    <View style={[styles.shareCardFrame, { backgroundColor: cardBgColor, borderColor: cardBorderColor }]}>
                      <View style={styles.shareCardHeader}>
                        <Image
                          source={require('./assets/church-logo.png')}
                          style={styles.brandLogo}
                          resizeMode="contain"
                        />
                        <View style={{ marginLeft: 10, flex: 1 }}>
                          <Text style={styles.shareCardChurchName}>የመከኒሳ ደብረ ገነት ቅዱስ ሚካኤል ካቴድራል</Text>
                          <Text style={styles.shareCardSubName}>ፍሬ-ሃይማኖት ሰንበት ት/ቤት መዝሙር ደብተር</Text>
                        </View>
                      </View>

                      <View style={styles.heroRule}><View style={styles.heroRuleAccent} /></View>

                      <Text style={styles.shareCardTitle}>
                        መዝሙር ቁ. {selectedHymn.number} — {selectedHymn.title}
                      </Text>
                      <Text style={styles.shareCardCategory}>
                        {selectedHymn.category}
                      </Text>

                      <View style={styles.shareCardLyricsBox}>
                        {selectedHymn.verses.map((verse, idx) => (
                          <Text key={idx} style={styles.shareCardLyricsText}>
                            {verse}
                          </Text>
                        ))}
                      </View>

                      <View style={styles.shareCardFooter}>
                        <Text style={styles.shareCardFooterText}>
                          “በመዝሙርና በውዳሴ እግዚአብሔርን አመስግኑ”
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })()}

              <Pressable
                onPress={() => shareHymnLyrics(selectedHymn)}
                style={[styles.websiteBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 20 }]}
              >
                <Text style={styles.websiteBtnIcon}>🔗</Text>
                <Text style={[styles.websiteBtnText, { color: theme.closeFooterBtnText }]}>
                  ይህንን መዝሙር በጽሑፍ አጋራ (Share Text)
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setShareCardModalVisible(false)}
                style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 14 }]}
              >
                <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>
                  ← ወደ መዝሙሩ ተመለስ
                </Text>
              </Pressable>
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>

      {/* 100% TRUE FULL SCREEN HYMN DETAIL VIEW */}
      <Modal
        animationType="slide"
        visible={!!selectedHymn}
        onRequestClose={() => setSelectedHymn(null)}
      >
        {selectedHymn && (
          <SafeAreaView style={[styles.fullScreenArea, { backgroundColor: theme.safeAreaBg }]}>
            <StatusBar style={isDarkMode ? 'light' : 'dark'} />

            {/* Background Sunday School Logo Watermark */}
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                <Image
                  source={require('./assets/church-logo.png')}
                  style={{
                    width: 340,
                    height: 340,
                    opacity: isDarkMode ? 0.15 : 0.18,
                  }}
                  resizeMode="contain"
                />
              </View>
            </View>

            {/* Top Navigation Bar */}
            <View style={[styles.fullNavTop, { borderBottomColor: theme.cardDividerBg }]}>
              <Pressable
                onPress={() => setSelectedHymn(null)}
                style={[styles.backNavBtn, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
              >
                <Text style={[styles.backNavBtnText, { color: theme.topBarText }]}>← ተመለስ</Text>
              </Pressable>

              <View style={styles.fullNavTitleGroup}>
                <Text style={[styles.fullNavNumber, { color: theme.hymnNumberText }]}>
                  መዝሙር ቁ. {selectedHymn.number}
                </Text>
              </View>

              <View style={styles.fullNavActions}>
                <Pressable
                  onPress={() => shareHymnLyrics(selectedHymn)}
                  style={[styles.topAction, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
                >
                  <Text style={styles.topActionIconText}>🔗</Text>
                </Pressable>

                <Pressable
                  onPress={() => toggleFavorite(selectedHymn.id)}
                  style={[
                    styles.topAction,
                    favorites.includes(selectedHymn.id) && (isDarkMode ? styles.topActionActiveDarkFav : styles.topActionActive),
                  ]}
                >
                  <Text style={[styles.topActionText, favorites.includes(selectedHymn.id) && styles.favoriteIconActive]}>
                    {favorites.includes(selectedHymn.id) ? '♥' : '♡'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Scrollable Hymn Full View */}
            <ScrollView
              style={{ flex: 1, width: '100%' }}
              contentContainerStyle={[styles.fullScreenContentContainer, { flexGrow: 1, paddingBottom: 220 }]}
              showsVerticalScrollIndicator={true}
              nestedScrollEnabled={true}
              scrollEnabled={true}
              overScrollMode="always"
              bounces={true}
              alwaysBounceVertical={true}
              scrollEventThrottle={16}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={[styles.fullHymnTitle, { color: theme.detailTitleText }]}>
                {selectedHymn.title}
              </Text>
              <Text style={[styles.fullHymnCategory, { color: theme.detailCategoryText }]}>
                {selectedHymn.category}  ·  {selectedHymn.description}
              </Text>

              {/* Audio Player Widget (ድምፁን ከላይ ጹሁፉን ከታች) */}
              {hasHymnAudio(selectedHymn.number) && (
                <View style={[styles.audioPlayerCard, { backgroundColor: theme.heroBg, borderColor: '#E5C47F' }]}>
                  <View style={styles.audioPlayerInfoRow}>
                    <Text style={{ fontSize: 28 }}>🎵</Text>
                    <View style={{ marginLeft: 12, flex: 1 }}>
                      <Text style={styles.audioPlayerTitle}>የኦርቶዶክስ ተዋሕዶ ኦሪጅናል ዜማ</Text>
                      <Text style={styles.audioPlayerSub}>መዝሙር ቁ. {selectedHymn.number} - {selectedHymn.title}</Text>
                    </View>
                    <Pressable
                      onPress={() => playHymnAudio(selectedHymn.number)}
                      style={styles.audioPlayBtn}
                    >
                      <Text style={{ fontSize: 22 }}>▶️</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.audioPlayerStatusText}>
                    {audioLoading ? '⏳ በመጫን ላይ...' : isPlayingAudio ? '🎶 ድምፅ በመጫወት ላይ ነው...' : '▶️ ድምፁን ለማዳመጥ Play (▶️) የሚለውን ይጫኑ'}
                  </Text>
                </View>
              )}

              {/* Floating Controls Bar with Font Size, Sepia Mahlet Theme, Collection & Share Card Buttons */}
              <View style={[styles.lyricsControlBar, { backgroundColor: readerThemeMode === 'sepia' ? '#EAE0C8' : theme.lyricsControlBarBg, marginTop: 14 }]}>
                <View style={styles.fontControls}>
                  <Text style={[styles.fontControlLabel, { color: readerThemeMode === 'sepia' ? '#5E4314' : theme.sectionSubtitle }]}>ጽሑፍ:</Text>
                  <Pressable
                    style={[styles.fontBtn, { backgroundColor: theme.fontBtnBg, borderColor: theme.fontBtnBorder }]}
                    onPress={decreaseFontSize}
                  >
                    <Text style={[styles.fontBtnText, { color: theme.fontBtnText }]}>A-</Text>
                  </Pressable>
                  <Text style={[styles.fontSizeDisplay, { color: theme.fontBtnText }]}>
                    {lyricsFontSize}
                  </Text>
                  <Pressable
                    style={[styles.fontBtn, { backgroundColor: theme.fontBtnBg, borderColor: theme.fontBtnBorder }]}
                    onPress={increaseFontSize}
                  >
                    <Text style={[styles.fontBtnText, { color: theme.fontBtnText }]}>A+</Text>
                  </Pressable>
                </View>

                {/* Sepia / Mahlet Theme & Ge'ez Font Toggle Buttons */}
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  <Pressable
                    onPress={() => setReaderThemeMode((prev) => (prev === 'sepia' ? 'system' : 'sepia'))}
                    style={[
                      styles.fontBtn,
                      {
                        backgroundColor: readerThemeMode === 'sepia' ? '#C29B38' : theme.fontBtnBg,
                        borderColor: readerThemeMode === 'sepia' ? '#C29B38' : theme.fontBtnBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.fontBtnText, { color: readerThemeMode === 'sepia' ? '#FFFFFF' : theme.fontBtnText, fontWeight: '800' }]}>
                      📜 ማኅሌት
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setFontStyleMode((prev) => (prev === 'geeuz' ? 'standard' : 'geeuz'))}
                    style={[
                      styles.fontBtn,
                      {
                        backgroundColor: fontStyleMode === 'geeuz' ? '#123C32' : theme.fontBtnBg,
                        borderColor: fontStyleMode === 'geeuz' ? '#123C32' : theme.fontBtnBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.fontBtnText, { color: fontStyleMode === 'geeuz' ? '#E5C47F' : theme.fontBtnText, fontWeight: '800' }]}>
                      ✍️ {fontStyleMode === 'geeuz' ? 'ግዕዝ' : 'መደበኛ'}
                    </Text>
                  </Pressable>
                </View>

                {/* Add to Collection & Share Card */}
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable
                    onPress={() => setAddToCollectionModalVisible(true)}
                    style={[styles.fontBtn, { backgroundColor: theme.fontBtnBg, borderColor: theme.fontBtnBorder }]}
                  >
                    <Text style={[styles.fontBtnText, { color: theme.fontBtnText }]}>📁</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setShareCardModalVisible(true)}
                    style={[styles.fontBtn, { backgroundColor: theme.fontBtnBg, borderColor: theme.fontBtnBorder }]}
                  >
                    <Text style={[styles.fontBtnText, { color: theme.fontBtnText }]}>📸</Text>
                  </Pressable>
                </View>
              </View>

              <View style={[styles.detailDivider, { backgroundColor: theme.cardDividerBg, marginVertical: 14 }]} />

              {/* Unified Sanctuary Reader Card with Sepia / Mahlet Reader Theme */}
              <View style={[
                styles.unifiedReaderCard,
                {
                  backgroundColor: readerThemeMode === 'sepia'
                    ? '#F4E4C1'
                    : isDarkMode
                      ? 'rgba(22, 35, 28, 0.88)'
                      : 'rgba(255, 255, 255, 0.88)',
                  borderColor: readerThemeMode === 'sepia' ? '#C29B38' : theme.stanzaBoxBorder,
                }
              ]}>
                {(() => {
                  return selectedHymn.verses.map((paragraph, index) => {
                    const trimmed = paragraph.trim();
                    const isChorus = /^አዝማች[፡፦\s]|^አዝ[፡፦\s]|^አዝማች$/i.test(trimmed);

                    return (
                      <View
                        key={index}
                        style={[
                          styles.readerBlock,
                          isChorus ? styles.chorusHighlightBox : styles.verseHighlightBox,
                          {
                            backgroundColor: isChorus
                              ? (readerThemeMode === 'sepia' ? 'rgba(194, 155, 56, 0.22)' : isDarkMode ? 'rgba(229, 196, 127, 0.12)' : 'rgba(250, 244, 226, 0.95)')
                              : 'transparent',
                            borderColor: isChorus ? '#E5C47F' : 'transparent',
                          },
                        ]}
                      >
                        {/* Stanza Badge Header (Only for Chorus) */}
                        {isChorus && (
                          <View style={styles.stanzaBadgeHeaderRow}>
                            <View style={styles.chorusBadgePill}>
                              <Text style={styles.chorusBadgeText}>🎶 አዝማች (Chorus)</Text>
                            </View>
                          </View>
                        )}

                        <Text
                          style={[
                            styles.readerText,
                            isChorus && styles.chorusTextStyled,
                            {
                              color: readerThemeMode === 'sepia'
                                ? '#3D2A08'
                                : isChorus
                                  ? (isDarkMode ? '#E5C47F' : '#8A5E12')
                                  : theme.stanzaText,
                              fontSize: lyricsFontSize,
                              lineHeight: lyricsFontSize * 1.76,
                              fontFamily: fontStyleMode === 'geeuz' ? 'serif' : undefined,
                              letterSpacing: fontStyleMode === 'geeuz' ? 0.6 : 0,
                              fontWeight: fontStyleMode === 'geeuz' ? '700' : isChorus ? '700' : '500',
                            },
                          ]}
                        >
                          {paragraph}
                        </Text>
                      </View>
                    );
                  });
                })()}
                {selectedHymn.author && (
                  <Text style={[styles.authorNote, { color: readerThemeMode === 'sepia' ? '#6E521E' : theme.authorNoteText }]}>
                    — {selectedHymn.author}
                  </Text>
                )}
              </View>

              {/* Personal Hymn Note Section */}
              <View style={[styles.noteSectionCard, { backgroundColor: isDarkMode ? 'rgba(22, 35, 28, 0.88)' : 'rgba(255, 255, 255, 0.88)', borderColor: theme.stanzaBoxBorder }]}>
                <Text style={[styles.noteSectionTitle, { color: theme.detailTitleText }]}>
                  📝 የግል ማስታወሻ (Personal Note)
                </Text>
                <TextInput
                  style={[
                    styles.noteTextInput,
                    {
                      backgroundColor: isDarkMode ? '#101B15' : '#F9F8F4',
                      color: theme.stanzaText,
                      borderColor: theme.fontBtnBorder,
                    },
                  ]}
                  placeholder="ስለዚህ መዝሙር ያለዎትን ማስታወሻ ወይም አስተያየት እዚህ ይጻፉ..."
                  placeholderTextColor={isDarkMode ? '#6A8275' : '#999999'}
                  multiline
                  value={hymnNote}
                  onChangeText={handleNoteChange}
                />
              </View>

              <Pressable
                onPress={() => setSelectedHymn(null)}
                style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 24, paddingVertical: 14 }]}
              >
                <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>
                  ← ወደ ዋናው የመዝሙር ማውጫ ተመለስ
                </Text>
              </Pressable>
            </ScrollView>
          </SafeAreaView>
        )}
      </Modal>

      {/* DAILY SYNAXARIUM & READINGS MODAL */}
      <Modal
        animationType="slide"
        visible={synaxariumModalVisible}
        onRequestClose={() => setSynaxariumModalVisible(false)}
      >
        <SafeAreaView style={[styles.fullScreenArea, { backgroundColor: theme.safeAreaBg }]}>
          <StatusBar style={isDarkMode ? 'light' : 'dark'} />

          <View style={[styles.fullNavTop, { borderBottomColor: theme.cardDividerBg }]}>
            <Pressable
              onPress={() => setSynaxariumModalVisible(false)}
              style={[styles.backNavBtn, { backgroundColor: theme.searchBoxBg, borderColor: theme.searchBoxBorder }]}
            >
              <Text style={[styles.backNavBtnText, { color: theme.topBarText }]}>← ተመለስ</Text>
            </Pressable>

            <View style={styles.fullNavTitleGroup}>
              <Text style={[styles.fullNavNumber, { color: theme.topBarText }]}>
                📖 የዕለቱ ስንክሳር እና በዓል
              </Text>
            </View>

            <View style={{ width: 60 }} />
          </View>

          <ScrollView contentContainerStyle={styles.fullScreenContentContainer} showsVerticalScrollIndicator={true}>
            <View style={[styles.synaxariumDateBadge, { backgroundColor: theme.cardAccentBg }]}>
              <Text style={[styles.synaxariumDateText, { color: theme.hymnNumberText }]}>
                📅 {ethiopicDate.monthName} {ethiopicDate.day}፣ {ethiopicDate.year} ዓ.ም
              </Text>
            </View>

            <Text style={[styles.synaxariumFeastTitle, { color: theme.detailTitleText }]}>
              {dailySynaxarium.title}
            </Text>

            <Text style={[styles.synaxariumSaintsSub, { color: theme.eyebrowText }]}>
              ዕለታዊ መታሰቢያ፡ {dailySynaxarium.saints}
            </Text>

            <View style={[styles.detailDivider, { backgroundColor: theme.cardDividerBg, marginVertical: 14 }]} />

            <Text style={[styles.synaxariumBodyText, { color: theme.stanzaText, lineHeight: 24 }]}>
              {dailySynaxarium.summary}
            </Text>

            {/* Daily Bible Reading Section */}
            {dailySynaxarium.reading && (
              <View style={[styles.synaxariumTipBox, { backgroundColor: theme.cardAccentBg, marginTop: 16 }]}>
                <Text style={[styles.synaxariumDateText, { color: theme.hymnNumberText, fontSize: 13, fontWeight: '800' }]}>
                  📖 የዕለቱ የመጽሐፍ ቅዱስ ንባባት (Daily Scripture Readings)፦
                </Text>
                <Text style={[styles.synaxariumBodyText, { color: theme.stanzaText, marginTop: 6, fontWeight: '800', fontSize: 15 }]}>
                  {dailySynaxarium.reading}
                </Text>
              </View>
            )}

            <View style={[styles.synaxariumTipBox, { backgroundColor: theme.cardAccentBg, marginTop: 16 }]}>
              <Text style={[styles.synaxariumTipText, { color: theme.stanzaText }]}>
                💡 «በዚህች ዕለት የሚታሰበውን በዓል በማሰብ እና ስንክሳሩን በማንበብ አምላካችንን እናመሰግናለን። የቅዱሳን በረከት ከእኛ ጋር ይሁን።»
              </Text>
            </View>

            <Pressable
              onPress={() => setSynaxariumModalVisible(false)}
              style={[styles.closeFooterBtn, { backgroundColor: theme.closeFooterBtnBg, marginTop: 30, paddingVertical: 14 }]}
            >
              <Text style={[styles.closeFooterBtnText, { color: theme.closeFooterBtnText }]}>
                ← ወደ ዋናው ገጽ ተመለስ
              </Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Fixed Bottom Tab Navigation Bar */}
      <View style={[styles.bottomTabBar, { backgroundColor: theme.modalBg, borderTopColor: theme.cardDividerBg }]}>
        <Pressable
          onPress={() => { setShowDirectory(false); setFavoritesOnly(false); setSelectedCollectionId(null); }}
          style={styles.bottomTabItem}
        >
          <Text style={styles.bottomTabIcon}>🏠</Text>
          <Text style={[styles.bottomTabLabel, { color: (!showDirectory && !favoritesOnly && !selectedCollectionId) ? '#C6614C' : theme.sectionSubtitle }]}>Home</Text>
        </Pressable>

        <Pressable
          onPress={() => { setShowDirectory(true); setFavoritesOnly(false); setSelectedCollectionId(null); setSelectedCategory('ሁሉም'); }}
          style={styles.bottomTabItem}
        >
          <Text style={styles.bottomTabIcon}>🎵</Text>
          <Text style={[styles.bottomTabLabel, { color: (showDirectory && !favoritesOnly && !selectedCollectionId) ? '#C6614C' : theme.sectionSubtitle }]}>Hymns</Text>
        </Pressable>

        <Pressable
          onPress={() => { setFavoritesOnly(true); setShowDirectory(true); setSelectedCollectionId(null); }}
          style={styles.bottomTabItem}
        >
          <Text style={styles.bottomTabIcon}>♥</Text>
          <Text style={[styles.bottomTabLabel, { color: favoritesOnly ? '#C6614C' : theme.sectionSubtitle }]}>Favorites</Text>
        </Pressable>

        <Pressable
          onPress={() => setAboutModalVisible(true)}
          style={styles.bottomTabItem}
        >
          <Text style={styles.bottomTabIcon}>ℹ️</Text>
          <Text style={[styles.bottomTabLabel, { color: theme.sectionSubtitle }]}>About</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  page: { paddingHorizontal: 18, paddingBottom: 28 },
  topBar: { paddingTop: 28, paddingBottom: 16 },
  topBarRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginTop: 4 },
  brandLogo: { width: 48, height: 48, borderRadius: 12, backgroundColor: '#FFFFFF', padding: 2 },
  brandTextGroup: { marginLeft: 10, flex: 1 },
  brandName: { fontSize: 20, fontWeight: '800' },
  brandSub: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 0.4, textAlign: 'center', marginTop: 4 },
  institutionTitle: {
    fontSize: 14, fontWeight: '800', lineHeight: 21,
    textAlign: 'center', marginTop: 4,
  },
  actionButtonsRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  topAction: {
    height: 36, width: 36, borderRadius: 12, borderWidth: 1, borderColor: '#E5E3D9',
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
  },
  topActionActive: { backgroundColor: '#F9E8E2', borderColor: '#F0D8D0' },
  topActionActiveDark: { backgroundColor: '#222C27', borderColor: '#3A4B42' },
  topActionActiveDarkFav: { backgroundColor: '#3A201A', borderColor: '#522D24' },
  topActionIconText: { fontSize: 15 },
  topActionText: { fontSize: 18, color: '#6E756C', lineHeight: 22 },
  topActionTextActive: { color: '#C6614C' },

  directoryNavTopRow: { marginVertical: 12 },

  /* MONTH DIRECTORY CARD STYLES */
  monthDirectoryCard: {
    borderRadius: 18, borderWidth: 1.5, padding: 14, flexDirection: 'row',
    alignItems: 'center', elevation: 2,
  },
  monthCardIconBadge: {
    width: 44, height: 44, borderRadius: 14, justifyContent: 'center',
    alignItems: 'center', marginRight: 12,
  },
  monthCardIconText: { fontSize: 20 },
  monthCardCopy: { flex: 1 },
  monthCardTitle: { fontSize: 15, fontWeight: '800' },
  monthCardSub: { fontSize: 11, marginTop: 2, fontStyle: 'italic' },
  monthCardBtnPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  monthCardBtnPillText: { fontSize: 11, fontWeight: '800' },

  /* GRAND FRONT PAGE LANDING DASHBOARD STYLES */
  grandFrontHeroCard: {
    borderRadius: 20, padding: 12, paddingTop: 12, paddingBottom: 12,
    alignItems: 'center', marginTop: 2, overflow: 'hidden', elevation: 3,
    borderWidth: 1.5, borderColor: '#E5C47F',
  },
  frontPageCrossEyebrow: {
    color: '#E5C47F', fontSize: 11, fontWeight: '700', textAlign: 'center',
    letterSpacing: 0.5, marginBottom: 8,
  },
  frontPageEmblemRing: {
    width: 86, height: 86, borderRadius: 43, borderWidth: 3, borderColor: '#E5C47F',
    justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF',
    elevation: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 }, marginBottom: 12,
  },
  frontPageLogoImg: { width: 78, height: 78, borderRadius: 39 },
  frontPageCathedralName: {
    color: '#FFFDF6', fontSize: 16, fontWeight: '800', textAlign: 'center',
    lineHeight: 22,
  },
  frontPageSchoolName: {
    color: '#E5C47F', fontSize: 13, fontWeight: '700', textAlign: 'center',
    marginTop: 4,
  },
  frontPageMainTitle: {
    color: '#FFFDF6', fontSize: 28, fontWeight: '900', textAlign: 'center',
    marginTop: 10, letterSpacing: 0.5,
  },
  frontPageSubCaption: {
    color: '#D5DED8', fontSize: 12, textAlign: 'center', marginTop: 4,
  },
  grandCtaGoBtn: {
    backgroundColor: '#E5C47F', paddingHorizontal: 22, paddingVertical: 14,
    borderRadius: 16, marginTop: 18, elevation: 4, shadowColor: '#000',
    shadowOpacity: 0.25, shadowRadius: 5, shadowOffset: { width: 0, height: 2 },
  },
  grandCtaGoBtnText: {
    color: '#0F1411', fontSize: 15, fontWeight: '900', letterSpacing: 0.3,
  },

  hero: {
    borderRadius: 22, padding: 18, paddingTop: 18,
    overflow: 'hidden', marginTop: 4,
  },
  heroGlow: {
    position: 'absolute', width: 190, height: 190, borderRadius: 100,
    borderWidth: 1, borderColor: 'rgba(230,198,135,0.2)', right: -56, top: -65,
  },
  heroContentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroCopy: { flex: 1, marginRight: 10 },
  heroEyebrow: { color: '#E5C47F', fontSize: 11, letterSpacing: 1 },
  heroTitle: { color: '#FFFDF6', fontSize: 23, lineHeight: 32, fontWeight: '700', marginTop: 5 },
  heroCaption: { color: '#D5DED8', fontSize: 11, marginTop: 4 },
  quickDialHeroBadge: {
    backgroundColor: 'rgba(229,196,127,0.18)', borderWidth: 1, borderColor: '#E5C47F',
    borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10, alignItems: 'center',
    marginLeft: 10,
  },
  quickDialHeroNum: { color: '#E5C47F', fontSize: 22, fontWeight: '800' },
  quickDialHeroLabel: { color: '#FFFDF6', fontSize: 10, marginTop: 2, fontWeight: '600' },

  heroRule: { height: 1, backgroundColor: 'rgba(255,255,255,0.16)', marginTop: 14, marginBottom: 8, width: '100%' },
  heroRuleAccent: { height: 2, width: 36, backgroundColor: '#E5C47F', marginTop: -1, alignSelf: 'center' },
  heroQuote: { color: '#E5D8B8', fontSize: 11, fontStyle: 'italic', textAlign: 'center' },

  /* Daily Card Styles */
  dailyCard: {
    borderRadius: 18, borderWidth: 1, padding: 16, marginTop: 14,
  },
  dailyCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dailyBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dailyIcon: { fontSize: 16 },
  dailyBadgeTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  seasonNoticePill: {
    backgroundColor: 'rgba(229,196,127,0.25)', paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 8, alignSelf: 'flex-start', marginTop: 8,
  },
  seasonNoticeText: { color: '#B38B3A', fontSize: 11, fontWeight: '700' },
  shuffleBtn: { paddingHorizontal: 6, paddingVertical: 2 },
  shuffleBtnText: { fontSize: 11, fontWeight: '600' },
  dailyHymnTitle: { fontSize: 15, fontWeight: '700', marginTop: 8 },
  dailyHymnVerse: { fontSize: 12, marginTop: 5, fontStyle: 'italic', lineHeight: 18 },
  dailyFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  dailyReadBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  dailyReadBtnText: { fontSize: 11, fontWeight: '700' },

  searchBox: {
    minHeight: 50, flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderRadius: 15, marginTop: 16, paddingHorizontal: 14,
  },
  searchIcon: { fontSize: 22, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 13, paddingVertical: 10 },
  clearSearch: { fontSize: 20, paddingLeft: 8 },

  collectionBarHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 18, marginBottom: 6,
  },
  collectionBarTitle: { fontSize: 14, fontWeight: '800' },
  addCollectionBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  addCollectionBtnText: { fontSize: 11, fontWeight: '700' },

  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  sectionTitle: { fontSize: 18, fontWeight: '700' },
  sectionSubtitle: { fontSize: 11, marginTop: 2 },
  countBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  countText: { fontSize: 10, fontWeight: '600' },

  categoryList: { paddingTop: 10, paddingBottom: 10, gap: 8 },
  categoryChip: {
    borderRadius: 11, paddingHorizontal: 14, paddingVertical: 8,
    borderWidth: 1,
  },
  categoryText: { fontSize: 12 },
  categoryTextActiveBold: { fontWeight: '600' },

  hymnList: { gap: 10 },
  hymnCard: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 14 },
  hymnMain: { flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingBottom: 11 },
  hymnNumber: {
    width: 40, height: 40, borderRadius: 12,
    justifyContent: 'center', alignItems: 'center',
  },
  hymnNumberText: { fontSize: 12, fontWeight: '700' },
  hymnCopy: { flex: 1, marginLeft: 12, marginRight: 6 },
  hymnTitle: { fontSize: 14, fontWeight: '700', fontFamily: 'serif', letterSpacing: 0.3 },
  hymnDescription: { fontSize: 11, marginTop: 3, fontStyle: 'italic' },
  chevron: { fontSize: 22, marginLeft: 2 },
  cardDivider: { height: 1 },
  cardFooter: { height: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  categoryLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  categoryDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#C6A76B' },
  categoryLabelText: { fontSize: 10 },
  favoriteIcon: { color: '#8C8F86', fontSize: 19, lineHeight: 22 },
  favoriteIconActive: { color: '#C6614C' },

  loadMoreBtn: {
    paddingVertical: 13, borderRadius: 14, alignItems: 'center',
    marginVertical: 10,
  },
  loadMoreBtnText: { fontSize: 12, fontWeight: '700' },

  emptyState: {
    borderRadius: 18, alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 26, borderWidth: 1,
  },
  emptyIcon: { color: '#B09A6D', fontSize: 28 },
  emptyTitle: { fontSize: 14, fontWeight: '700', marginTop: 8 },
  emptyCaption: { fontSize: 11, marginTop: 4, textAlign: 'center' },
  footerNoteBox: { marginTop: 22, alignItems: 'center', gap: 4 },
  footerNote: { fontSize: 10, textAlign: 'center' },
  footerSubNote: { fontSize: 11, fontWeight: '600', textAlign: 'center' },

  /* 3-Dots Dropdown Menu Styles */
  menuDropdownCard: {
    width: '85%', padding: 20, borderRadius: 22, borderWidth: 1.5, elevation: 8,
  },
  menuDropdownHeaderTitle: { fontSize: 16, fontWeight: '800' },
  menuItemRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 10,
    borderRadius: 14, marginVertical: 4,
  },
  menuItemIcon: { fontSize: 22, marginRight: 12 },
  menuItemTextGroup: { flex: 1 },
  menuItemTitle: { fontSize: 15, fontWeight: '800' },
  menuItemSub: { fontSize: 11, marginTop: 2 },

  /* Modal Quick Jump */
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.65)' },
  quickModalBox: { width: '85%', padding: 22, borderRadius: 22, elevation: 5 },
  quickModalTitle: { fontSize: 18, fontWeight: '700' },
  quickModalSub: { fontSize: 11, marginTop: 4 },
  quickModalInput: {
    borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10,
    fontSize: 16, marginTop: 14, fontWeight: '600', textAlign: 'center',
  },
  quickModalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  quickModalBtnCancel: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  quickModalBtnCancelText: { fontSize: 12, fontWeight: '600' },
  quickModalBtnGo: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 },
  quickModalBtnGoText: { fontSize: 12, fontWeight: '700' },
  modalBackdropPress: { ...StyleSheet.absoluteFillObject },

  /* Share Card Styles */
  shareCardFrame: {
    borderRadius: 22, padding: 20, borderWidth: 2, borderColor: '#E5C47F',
    marginTop: 10, elevation: 4,
  },
  shareCardHeader: { flexDirection: 'row', alignItems: 'center' },
  shareCardChurchName: { color: '#E5C47F', fontSize: 12, fontWeight: '800' },
  shareCardSubName: { color: '#FFFDF6', fontSize: 10, marginTop: 2 },
  shareCardTitle: { color: '#FFFDF6', fontSize: 20, fontWeight: '800', marginTop: 12 },
  shareCardCategory: { color: '#E5C47F', fontSize: 11, marginTop: 2 },
  shareCardLyricsBox: {
    backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 14, padding: 14,
    marginTop: 14, gap: 8,
  },
  shareCardLyricsText: { color: '#FFFDF6', fontSize: 14, lineHeight: 22, fontWeight: '500' },
  shareCardFooter: { marginTop: 14, alignItems: 'center' },
  shareCardFooterText: { color: '#E5D8B8', fontSize: 11, fontStyle: 'italic' },

  /* About Modal Styles */
  aboutHeaderRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  aboutLogo: { width: 50, height: 50, borderRadius: 12, backgroundColor: '#FFFFFF', padding: 2 },
  aboutHeaderText: { marginLeft: 12, flex: 1 },
  aboutAppTitle: { fontSize: 18, fontWeight: '700' },
  aboutAppSub: { fontSize: 10, marginTop: 2, lineHeight: 14 },
  aboutVersion: { fontSize: 10, fontWeight: '600', marginTop: 4 },

  aboutCardBox: { borderRadius: 16, padding: 14, marginTop: 12 },
  aboutCardTitle: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
  aboutCardBody: { fontSize: 12, lineHeight: 19, fontWeight: '500' },

  developerNameTitle: { fontSize: 15, fontWeight: '800' },
  feedbackNoticePill: { marginTop: 8 },
  feedbackNoticeText: { fontSize: 11, lineHeight: 17, fontStyle: 'italic' },

  developerSectionHeader: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3, marginBottom: 12 },
  contactList: { gap: 10, marginTop: 12 },
  contactCard: {
    flexDirection: 'row', alignItems: 'center', padding: 12,
    borderRadius: 14, borderWidth: 1,
  },
  contactIcon: { fontSize: 20, marginRight: 10 },
  contactCopy: { flex: 1 },
  contactLabel: { fontSize: 10 },
  contactValue: { fontSize: 13, fontWeight: '700', marginTop: 2 },
  contactActionArrow: { fontSize: 11, fontWeight: '700', marginLeft: 6 },

  systemsCardBox: {
    borderRadius: 16, padding: 16, marginTop: 14, borderWidth: 1.5,
  },
  systemsTitle: { fontSize: 13, fontWeight: '800' },
  systemsSub: { fontSize: 11, marginTop: 4, lineHeight: 16 },
  websiteBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, marginTop: 12,
  },
  websiteBtnIcon: { fontSize: 16, marginRight: 8 },
  websiteBtnText: { fontSize: 12, fontWeight: '800' },

  /* Full Screen Hymn Detail Styles */
  fullScreenArea: { flex: 1, width: '100%', height: '100%' },
  fullNavTop: {
    height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, borderBottomWidth: 1,
  },
  backNavBtn: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12, borderWidth: 1,
  },
  backNavBtnText: { fontSize: 13, fontWeight: '700' },
  fullNavTitleGroup: { alignItems: 'center' },
  fullNavNumber: { fontSize: 15, fontWeight: '800' },
  fullNavActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  fullScreenContentContainer: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 220, flexGrow: 1 },
  fullHymnTitle: { fontSize: 24, fontWeight: '800', lineHeight: 34, fontFamily: 'serif', letterSpacing: 0.4 },
  fullHymnCategory: { fontSize: 12, marginTop: 5 },

  lyricsControlBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14,
  },
  fontControls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fontControlLabel: { fontSize: 11 },
  fontBtn: {
    paddingHorizontal: 9, paddingVertical: 4,
    borderRadius: 6, borderWidth: 1,
  },
  fontBtnText: { fontSize: 12, fontWeight: '700' },
  fontSizeDisplay: { fontSize: 11, fontWeight: '600', width: 16, textAlign: 'center' },

  detailDivider: { height: 1 },
  unifiedReaderCard: {
    borderRadius: 20, padding: 18, borderWidth: 1, width: '100%', gap: 12,
  },
  readerBlock: {
    borderRadius: 12, paddingVertical: 4, paddingHorizontal: 6,
  },
  chorusInsetBlock: {
    marginLeft: 14, paddingLeft: 12, paddingVertical: 8,
    borderLeftWidth: 3.5, borderLeftColor: '#E5C47F',
    borderRadius: 8,
  },
  readerText: { fontWeight: '500', flexWrap: 'wrap' },
  chorusTextStyled: { fontWeight: '700' },
  authorNote: { fontSize: 12, fontStyle: 'italic', textAlign: 'right', marginTop: 8 },
  closeFooterBtn: {
    borderRadius: 16, alignItems: 'center',
    paddingVertical: 12,
  },
  closeFooterBtnText: { fontSize: 13, fontWeight: '800' },
  developerAvatarRing: {
    width: 92, height: 92, borderRadius: 46, borderWidth: 3, borderColor: '#E5C47F',
    justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF',
    elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 }, overflow: 'hidden',
  },
  developerAvatarImg: { width: 86, height: 86, borderRadius: 43 },
  developerRoleSub: { fontSize: 12 },
  shortcutCard: {
    flex: 1, minWidth: '47%', borderRadius: 16, borderWidth: 1, padding: 14,
    alignItems: 'flex-start', elevation: 2,
  },
  shortcutIcon: { fontSize: 24, marginBottom: 6 },
  shortcutTitle: { fontSize: 14, fontWeight: '800' },
  shortcutSub: { fontSize: 11, marginTop: 2 },
  noteSectionCard: {
    borderRadius: 20, padding: 16, borderWidth: 1, width: '100%', marginTop: 16,
  },
  noteSectionTitle: { fontSize: 14, fontWeight: '800', marginBottom: 10 },
  noteTextInput: {
    borderRadius: 12, padding: 12, borderWidth: 1, minHeight: 90,
    fontSize: 14, textAlignVertical: 'top',
  },
  synaxariumDateBadge: {
    paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, alignSelf: 'flex-start', marginBottom: 8,
  },
  synaxariumDateText: { fontSize: 13, fontWeight: '700' },
  synaxariumFeastTitle: { fontSize: 18, fontWeight: '800', marginTop: 4 },
  synaxariumSaintsSub: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  synaxariumBodyText: { fontSize: 15, fontWeight: '500' },
  synaxariumTipBox: { padding: 12, borderRadius: 12 },
  synaxariumTipText: { fontSize: 13, fontStyle: 'italic', lineHeight: 18 },
  bottomTabBar: {
    height: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
    borderTopWidth: 1, paddingBottom: 4, elevation: 8,
  },
  bottomTabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  bottomTabIcon: { fontSize: 20, marginBottom: 2 },
  bottomTabLabel: { fontSize: 10, fontWeight: '700' },
  churchBannerPhotoContainer: {
    width: '100%', height: 120, borderRadius: 12, overflow: 'hidden',
    marginBottom: 6, borderWidth: 1, borderColor: '#E5C47F',
  },
  churchBannerPhotoImg: { width: '100%', height: '100%' },
  serviceSlideCard: {
    borderRadius: 14, borderWidth: 1, padding: 8, marginTop: 8, alignItems: 'center',
    elevation: 2,
  },
  serviceSlideHeader: { marginBottom: 6, alignItems: 'center' },
  serviceSlideTitle: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
  serviceSlideScrollContainer: { alignItems: 'center' },
  serviceSlideImageWrapper: {
    width: 250, height: 105, borderRadius: 10, overflow: 'hidden', marginHorizontal: 4,
    borderWidth: 1, borderColor: '#E5C47F', backgroundColor: '#000',
  },
  serviceSlideImg: { width: '100%', height: '100%' },
  dotIndicatorsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 },
  dotIndicator: { width: 6, height: 6, borderRadius: 3 },
  cardThemeSelectorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingHorizontal: 4 },
  cardThemeLabel: { fontSize: 12, fontWeight: '700' },
  cardThemeBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  feastGroupHeader: {
    fontSize: 15, fontWeight: '800', marginTop: 14, marginBottom: 6,
  },
  dailySynaxariumHomeCard: {
    borderRadius: 18, borderWidth: 1.5, padding: 16, marginTop: 16, elevation: 3,
  },
  dailySynaxariumHeaderRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8,
  },
  dailySynaxariumBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  dailySynaxariumBadgeText: { fontSize: 12, fontWeight: '800' },
  notifToggleBtn: { padding: 4 },
  dailySynaxariumHomeTitle: { fontSize: 16, fontWeight: '800', marginTop: 4 },
  dailySynaxariumHomeSaints: { fontSize: 12, fontWeight: '700', marginTop: 3 },
  dailySynaxariumHomeSummary: { fontSize: 13, marginTop: 6, fontStyle: 'italic', lineHeight: 18 },
  dailySynaxariumFooterRow: { marginTop: 10, alignItems: 'flex-end' },
  dailySynaxariumReadMore: { fontSize: 12, fontWeight: '800' },
  audioPlayerCard: {
    borderRadius: 18, padding: 16, marginTop: 14, borderWidth: 1.5, borderColor: '#E5C47F', elevation: 3,
  },
  audioPlayerInfoRow: { flexDirection: 'row', alignItems: 'center' },
  audioPlayerTitle: { color: '#FFFDF6', fontSize: 14, fontWeight: '800' },
  audioPlayerSub: { color: '#D5DED8', fontSize: 11, marginTop: 2 },
  audioPlayBtn: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: '#E5C47F',
    justifyContent: 'center', alignItems: 'center', elevation: 4,
  },
  audioPlayerStatusText: { color: '#E5C47F', fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 10 },
  chorusHighlightBox: {
    borderRadius: 14, padding: 14, borderLeftWidth: 5, borderLeftColor: '#E5C47F',
    marginBottom: 14, borderWidth: 1, width: '100%',
  },
  verseHighlightBox: {
    paddingVertical: 10, paddingHorizontal: 12, marginBottom: 12, width: '100%',
  },
  stanzaBadgeHeaderRow: {
    flexDirection: 'row', alignItems: 'center', marginBottom: 6,
  },
  chorusBadgePill: {
    backgroundColor: '#E5C47F', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6,
  },
  chorusBadgeText: {
    color: '#0A110D', fontSize: 11, fontWeight: '900', letterSpacing: 0.3,
  },
  verseBadgePill: {
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6,
  },
  verseBadgeText: {
    fontSize: 10, fontWeight: '800',
  },
  autoResumeCard: {
    borderRadius: 18, borderWidth: 1.5, padding: 14, elevation: 3,
  },
  autoResumeHeaderRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6,
  },
  autoResumeBadgePill: {
    backgroundColor: '#E5C47F', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8,
  },
  autoResumeBadgeText: {
    color: '#0A110D', fontSize: 11, fontWeight: '900', letterSpacing: 0.3,
  },
  autoResumeHymnTitle: {
    fontSize: 15, fontWeight: '800', marginTop: 4,
  },
  autoResumeHymnSub: {
    fontSize: 11, fontWeight: '700', marginTop: 2,
  },
  autoResumeActionRow: {
    marginTop: 8, alignItems: 'flex-end',
  },
  autoResumeActionBtnText: {
    fontSize: 11, fontWeight: '800',
  },
  updateBannerCard: {
    borderRadius: 18, borderWidth: 1.5, padding: 14, marginBottom: 14, elevation: 4,
  },
  updateBannerHeaderRow: {
    flexDirection: 'row', alignItems: 'center', marginBottom: 10,
  },
  updateBannerTitle: { color: '#E5C47F', fontSize: 15, fontWeight: '900' },
  updateBannerSub: { color: '#FFFDF6', fontSize: 11, marginTop: 2, lineHeight: 16 },
  updateReloadBtn: {
    backgroundColor: '#E5C47F', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center',
  },
  updateReloadBtnText: { color: '#0F1411', fontSize: 13, fontWeight: '900' },
  redBadgeDot: {
    position: 'absolute', top: -2, right: -2, width: 14, height: 14,
    borderRadius: 7, backgroundColor: '#D9534F', borderWidth: 2.5, borderColor: '#FFFFFF',
    elevation: 4,
  },
  broadcastCard: {
    borderRadius: 18, borderWidth: 1.5, padding: 14, elevation: 4,
  },
  broadcastHeaderRow: {
    flexDirection: 'row', alignItems: 'center', marginBottom: 8,
  },
  broadcastTitle: { color: '#E5C47F', fontSize: 14, fontWeight: '900' },
  broadcastDate: { color: '#D5DED8', fontSize: 11, marginTop: 1 },
  broadcastText: { color: '#FFFDF6', fontSize: 13, lineHeight: 20, fontWeight: '600' },
  brandIconBadge: {
    width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center',
    marginRight: 10, elevation: 2,
  },
  brandIconText: { fontSize: 16, color: '#FFFFFF' },
  homeQuickGrid: {
    flexDirection: 'row', gap: 10, marginTop: 14,
  },
  homeQuickCard: {
    flex: 1, borderRadius: 16, borderWidth: 1.5, padding: 14, alignItems: 'center',
    elevation: 2,
  },
  homeQuickIcon: { fontSize: 24, marginBottom: 4 },
  homeQuickTitle: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
  homeQuickSub: { fontSize: 10, marginTop: 2, textAlign: 'center' },
  subFolderWrapperCard: {
    borderRadius: 16, borderWidth: 1.5, overflow: 'hidden', elevation: 2,
  },
  subFolderHeaderRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 12, paddingHorizontal: 14,
  },
  subFolderTitleText: { fontSize: 13, fontWeight: '800' },
  subFolderBadgePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  subFolderBadgeText: { fontSize: 10, fontWeight: '800' },
  subFolderArrowText: { fontSize: 14, fontWeight: '800' },
});
