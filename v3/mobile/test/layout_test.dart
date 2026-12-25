import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:parksmart/app.dart';
import 'package:parksmart/driver_home.dart';
import 'package:parksmart/inspection.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

void main() {
  for (final rtl in [false, true]) {
    testWidgets('Compact mobile booking and inspection, RTL=$rtl', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(360, 760);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      arabic = rtl;
      final now = DateTime.now();
      final place = {
        'id': 1,
        'rate': 8,
        'name': 'Al Massira',
        'arabic': 'المسيرة',
        'spaces': [
          {'id': 12, 'label': 'B12'},
        ],
      };
      Future<dynamic> request(String path, [RowData? data]) async {
        if (path == 'places')
          return [
            {...place, 'zone': '12'},
          ];
        if (path == 'inspect') return {'plate': '123A45', 'reason': 'missing'};
        return [];
      }

      Future<void> show(Widget screen) async {
        await tester.pumpWidget(
          MaterialApp(
            theme: design(rtl),
            locale: Locale(rtl ? 'ar' : 'fr'),
            supportedLocales: const [Locale('fr'), Locale('ar')],
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            home: Scaffold(body: screen),
          ),
        );
        await tester.pumpAndSettle();
        expect(
          tester.takeException(),
          isNull,
          reason: screen.runtimeType.toString(),
        );
      }

      await show(Login(true, request, (_) async {}));
      await show(
        Booking(place, now, now.add(const Duration(hours: 1)), request),
      );
      await tester.tap(find.text('B12'));
      await tester.enterText(find.byType(TextField), '123A45');
      await tester.tap(find.byType(FilledButton));
      await tester.pumpAndSettle();
      expect(find.text('123A45'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await show(Inspection(request));
      await tester.tap(find.byType(DropdownButtonFormField<int>));
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining('12 ·').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), '123A45');
      await tester.tap(find.text(t('Vérifier la plaque', 'تحقق من اللوحة')));
      await tester.pumpAndSettle();
      expect(find.text(state('missing')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
