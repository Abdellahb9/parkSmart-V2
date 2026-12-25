import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:intl/intl.dart' show DateFormat;
import 'package:mobile_scanner/mobile_scanner.dart';
import 'driver_home.dart';
import 'inspection.dart';

typedef RowData = Map<String, dynamic>;
const ink = Color(0xff101828), lime = Color(0xffc5f34a);
const storage = FlutterSecureStorage();
const base = String.fromEnvironment(
  'API_URL',
  defaultValue: 'http://10.0.2.2:4173/api',
);
bool arabic = false;
String t(String fr, String ar) => arabic ? ar : fr;
String name(RowData p) => p[arabic ? 'arabic' : 'name'];
String date(String value) =>
    DateFormat('dd/MM HH:mm').format(DateTime.parse(value).toLocal());
String state(String value) => switch (value) {
  'reserved' => t('Réservé', 'محجوز'),
  'active' => t('En cours', 'نشط'),
  'overdue' => t('Dépassement', 'تجاوز الوقت'),
  'cancelled' => t('Annulé', 'ملغى'),
  'finished' => t('Terminé', 'منتهٍ'),
  'expired' => t('Expiré', 'منتهي الصلاحية'),
  'missing' => t('Aucune session', 'لا توجد جلسة'),
  'zone' => t('Zone incorrecte', 'منطقة خاطئة'),
  'unpaid' => t('Non payé', 'غير مدفوع'),
  _ => value,
};
String errorMessage(String code) => switch (code) {
  'login' => t(
    'Identifiants incorrects ou session expirée',
    'بيانات خاطئة أو جلسة منتهية',
  ),
  'forbidden' => t('Accès refusé', 'الدخول مرفوض'),
  'time' => t('Vérifiez les horaires', 'تحقق من الوقت'),
  'duplicate' => t('Compte déjà existant', 'الحساب موجود بالفعل'),
  'taken' => t(
    'Place indisponible. Choisissez une autre place.',
    'المكان غير متاح. اختر مكاناً آخر.',
  ),
  'active' => t('Une session est déjà active', 'هناك جلسة نشطة بالفعل'),
  'missing' => t('Code inconnu', 'رمز غير معروف'),
  'state' => t(
    'État modifié. Actualisez la liste.',
    'تغيرت الحالة. حدّث القائمة.',
  ),
  'invalid' => t(
    'Vérifiez les informations saisies',
    'تحقق من المعلومات المدخلة',
  ),
  _ => t('Connexion impossible. Réessayez.', 'تعذر الاتصال. حاول مجدداً.'),
};
void launch(String role) async {
  WidgetsFlutterBinding.ensureInitialized();
  arabic = await storage.read(key: 'language') == 'ar';
  final token = await storage.read(key: role);
  dark = await storage.read(key: 'theme') == 'dark';
  runApp(ParkApp(role, token));
}

bool dark = false;
ThemeData design(bool night) {
  final surface = night ? const Color(0xff1d2939) : Colors.white;
  final base = ThemeData(
    useMaterial3: true,
    brightness: night ? Brightness.dark : Brightness.light,
    fontFamily: arabic ? 'PlexArabic' : 'Manrope',
    fontFamilyFallback: const ['PlexArabic', 'Manrope'],
    colorScheme: ColorScheme.fromSeed(
      seedColor: lime,
      brightness: night ? Brightness.dark : Brightness.light,
      primary: night ? lime : ink,
      onPrimary: night ? ink : Colors.white,
      surface: surface,
    ),
    scaffoldBackgroundColor: night ? ink : const Color(0xfff6f8fa),
  );
  final border = OutlineInputBorder(
    borderRadius: BorderRadius.circular(16),
    borderSide: BorderSide(color: base.dividerColor),
  );
  return base.copyWith(
    textTheme: base.textTheme.copyWith(
      headlineSmall: base.textTheme.headlineSmall!.copyWith(
        fontWeight: FontWeight.w800,
      ),
      titleLarge: base.textTheme.titleLarge!.copyWith(
        fontWeight: FontWeight.w800,
      ),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: base.scaffoldBackgroundColor,
      surfaceTintColor: Colors.transparent,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: surface,
      border: border,
      enabledBorder: border,
      focusedBorder: border.copyWith(
        borderSide: BorderSide(width: 2, color: night ? lime : ink),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: lime,
        foregroundColor: ink,
        textStyle: base.textTheme.titleMedium!.copyWith(
          fontWeight: FontWeight.w800,
        ),
        minimumSize: const Size(0, 54),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    ),
    cardTheme: CardThemeData(
      color: surface,
      elevation: 0,
      margin: const EdgeInsets.symmetric(vertical: 6),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: surface,
      indicatorColor: lime,
      height: 72,
      iconTheme: WidgetStateProperty.resolveWith(
        (s) => IconThemeData(
          color:
              s.contains(WidgetState.selected)
                  ? ink
                  : base.colorScheme.onSurface,
        ),
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: surface,
      showDragHandle: true,
    ),
  );
}

class Brand extends StatelessWidget {
  const Brand({super.key});
  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    textDirection: TextDirection.ltr,
    children: [
      Container(
        width: 34,
        height: 34,
        decoration: BoxDecoration(
          color: lime,
          borderRadius: BorderRadius.circular(11),
        ),
        child: const Icon(Icons.local_parking_rounded, color: ink),
      ),
      const SizedBox(width: 9),
      const Flexible(
        child: FittedBox(
          child: Text(
            'ParkSmart',
            style: TextStyle(
              fontFamily: 'Manrope',
              fontWeight: FontWeight.w900,
              letterSpacing: -1.1,
            ),
          ),
        ),
      ),
    ],
  );
}

class ParkApp extends StatefulWidget {
  final String role;
  final String? initialToken;
  const ParkApp(this.role, this.initialToken, {super.key});
  @override
  State<ParkApp> createState() => _ParkAppState();
}

class _ParkAppState extends State<ParkApp> {
  late String? token = widget.initialToken;
  bool get driver => widget.role == 'driver';
  Future<dynamic> request(String path, [RowData? data]) async {
    final uri = Uri.parse('$base/$path');
    final headers = {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer $token',
    };
    final response = await (data == null
            ? http.get(uri, headers: headers)
            : http.post(uri, headers: headers, body: jsonEncode(data)))
        .timeout(const Duration(seconds: 15));
    final result = jsonDecode(utf8.decode(response.bodyBytes));
    if (response.statusCode == 401 && token != null) {
      await storage.delete(key: widget.role);
      if (mounted) setState(() => token = null);
    }
    if (response.statusCode != 200) throw result['error'] as String;
    return result;
  }

  Future<void> logout() async {
    try {
      await request('logout', {});
    } catch (_) {}
    await storage.delete(key: widget.role);
    if (mounted) setState(() => token = null);
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    debugShowCheckedModeBanner: false,
    locale: Locale(t('fr', 'ar')),
    supportedLocales: const [Locale('fr'), Locale('ar')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    theme: design(false),
    darkTheme: design(true),
    themeMode: dark ? ThemeMode.dark : ThemeMode.light,
    home: Scaffold(
      appBar: AppBar(
        title: const Brand(),
        actions: [
          IconButton(
            tooltip: t('Apparence', 'المظهر'),
            icon: Icon(
              dark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
            ),
            onPressed: () {
              setState(() => dark = !dark);
              storage.write(key: 'theme', value: dark ? 'dark' : 'light');
            },
          ),
          TextButton(
            onPressed: () {
              setState(() => arabic = !arabic);
              storage.write(key: 'language', value: t('fr', 'ar'));
            },
            child: Text(t('العربية', 'Français')),
          ),
          if (token != null && !driver)
            IconButton(
              onPressed: logout,
              icon: const Icon(Icons.logout),
              tooltip: t('Déconnexion', 'تسجيل الخروج'),
            ),
        ],
      ),
      body: SafeArea(
        child:
            token == null
                ? Login(driver, request, (value) async {
                  await storage.write(key: widget.role, value: value);
                  if (mounted) setState(() => token = value);
                })
                : driver
                ? DriverHome(request, logout)
                : Inspection(request),
      ),
    ),
  );
}

typedef Request = Future<dynamic> Function(String path, [RowData? body]);
void notify(BuildContext context, String message) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
}

class Login extends StatefulWidget {
  final bool driver;
  final Request request;
  final Future<void> Function(String) onLogin;
  const Login(this.driver, this.request, this.onLogin, {super.key});
  @override
  State<Login> createState() => _LoginState();
}

class _LoginState extends State<Login> {
  final email = TextEditingController(), password = TextEditingController();
  bool busy = false;
  bool hide = true;
  @override
  void dispose() {
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> submit(bool register) async {
    setState(() => busy = true);
    final credentials = {'email': email.text, 'password': password.text};
    try {
      if (register) await widget.request('register', credentials);
      final user = await widget.request('login', {
        ...credentials,
        'role': widget.driver ? 'driver' : 'technician',
      });
      if (user['role'] != (widget.driver ? 'driver' : 'technician'))
        throw 'forbidden';
      if (widget.driver)
        await storage.write(key: 'driverEmail', value: user['email']);
      await widget.onLogin(user['token']);
    } catch (e) {
      if (mounted) notify(context, errorMessage(e.toString()));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(26),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: ink,
              borderRadius: BorderRadius.circular(28),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  widget.driver
                      ? Icons.directions_car_outlined
                      : Icons.qr_code_scanner,
                  color: lime,
                  size: 42,
                ),
                const SizedBox(height: 28),
                Text(
                  widget.driver
                      ? t('Bienvenue à Laâyoune', 'مرحباً بك في العيون')
                      : t('Contrôle du stationnement', 'مراقبة الوقوف'),
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 26,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          Text(
            widget.driver
                ? t('Espace conducteur', 'فضاء السائق')
                : t('Espace agent', 'فضاء المراقب'),
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 24),
          TextField(
            controller: email,
            keyboardType: TextInputType.emailAddress,
            textDirection: TextDirection.ltr,
            decoration: InputDecoration(
              labelText: t('E-mail', 'البريد الإلكتروني'),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: password,
            obscureText: hide,
            decoration: InputDecoration(
              suffixIcon: IconButton(
                onPressed: () => setState(() => hide = !hide),
                icon: Icon(
                  hide
                      ? Icons.visibility_outlined
                      : Icons.visibility_off_outlined,
                ),
              ),
              labelText: t('Mot de passe', 'كلمة المرور'),
            ),
          ),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: busy ? null : () => submit(false),
            child:
                busy
                    ? const CircularProgressIndicator()
                    : Text(t('Se connecter', 'تسجيل الدخول')),
          ),
          if (widget.driver)
            TextButton(
              onPressed: busy ? null : () => submit(true),
              child: Text(
                t(
                  'Créer un compte · 8 caractères minimum',
                  'إنشاء حساب · ٨ أحرف على الأقل',
                ),
              ),
            ),
        ],
      ),
    ),
  );
}

Future<String?> scan(BuildContext context) => Navigator.push<String>(
  context,
  MaterialPageRoute(builder: (_) => const Camera()),
);

class Camera extends StatefulWidget {
  const Camera({super.key});
  @override
  State<Camera> createState() => _CameraState();
}

class _CameraState extends State<Camera> {
  bool done = false;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(t('Scanner le code QR', 'مسح الرمز'))),
    body: MobileScanner(
      onDetect: (capture) {
        final code = capture.barcodes.firstOrNull?.rawValue;
        if (!done && code != null) {
          done = true;
          Navigator.pop(context, code);
        }
      },
      errorBuilder:
          (context, error) => Center(
            child: Text(t('Caméra indisponible', 'الكاميرا غير متاحة')),
          ),
    ),
  );
}
