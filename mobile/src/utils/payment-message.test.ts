import { readPaymentMessage, splitMessages } from './payment-message';

test('reads money that came in over UPI', () => {
  const found = readPaymentMessage(
    'Rs.500.00 credited to your a/c XX1234 on 14-12-26 from RAVI KUMAR via UPI Ref 412345678901. Avl Bal Rs 10,250.00'
  );
  expect(found).toEqual({
    direction: 'IN',
    amountPaise: 50000,
    paymentMethod: 'UPI',
    occurredOn: '2026-12-14',
    name: 'RAVI KUMAR',
    reference: '412345678901',
  });
});

test('reads money that went out, and ignores the balance', () => {
  const found = readPaymentMessage(
    'Avl Bal Rs 9,000. INR 1,250 debited from A/c XX99 on 03Dec26 to SRI TEXTILES.'
  );
  expect(found?.direction).toBe('OUT');
  expect(found?.amountPaise).toBe(125000);
  expect(found?.occurredOn).toBe('2026-12-03');
  expect(found?.name).toBe('SRI TEXTILES');
});

test('says nothing when no money moved', () => {
  expect(readPaymentMessage('Your OTP is 123456. Do not share it.')).toBeNull();
  expect(readPaymentMessage('Money credited soon')).toBeNull();
});

describe('Indian Overseas Bank messages', () => {
  const TODAY = '2026-12-15';
  const read = (text: string) => readPaymentMessage(text, TODAY);

  test('a UPI credit with the time after the day, and the payer before their UPI ID', () => {
    expect(
      read(
        'Your a/c no. XXXXX36 is credited by Rs.1500.00 on 2026-12-15 12:04:13.968  from SYLESH  P-sylesh1125-1@okaxis(UPI Ref no 634998496985)- IOB'
      )
    ).toEqual({
      direction: 'IN',
      amountPaise: 150000,
      paymentMethod: 'UPI',
      occurredOn: '2026-12-15',
      name: 'SYLESH P',
      reference: '634998496985',
    });
  });

  test.each([
    [
      'payee Ms Camlin  for Rs. 2000.00 on 2026-12-13, ref 634716277614',
      200000,
      '2026-12-13',
      'Camlin',
      '634716277614',
    ],
    [
      'payee SYLESH  P for Rs. 2500.00 on 2026-12-12, ref 671293854461',
      250000,
      '2026-12-12',
      'SYLESH P',
      '671293854461',
    ],
    [
      'payee meghalenin for Rs. 5000.00 on 2026-12-03, ref 633781520209',
      500000,
      '2026-12-03',
      'meghalenin',
      '633781520209',
    ],
    [
      'payee Prasath  . for Rs. 10000.00 on 2026-11-18, ref 668803937444',
      1000000,
      '2026-11-18',
      'Prasath',
      '668803937444',
    ],
  ])('a debit to %s', (middle, amountPaise, occurredOn, name, reference) => {
    const text = `Your a/c XXXXX36 debited for ${middle}.If not you, report to your bank immediately-IOB.`;
    expect(read(text)).toEqual({
      direction: 'OUT',
      amountPaise,
      paymentMethod: 'BANK',
      occurredOn,
      name,
      reference,
    });
  });

  test('a credit with the balance in it: the balance is neither the amount nor the day', () => {
    expect(
      read(
        'Rs.100000.00 Credited to SB-xxx4336 AcBal:100577.29 CLRBal: 100577.29 [UPI/667149 ] THANGACHIMADAM on 01-11-2026 13:57:29.IOB.'
      )
    ).toEqual({
      direction: 'IN',
      amountPaise: 10000000,
      paymentMethod: 'UPI',
      occurredOn: '2026-11-01',
      name: null,
      reference: null,
    });
  });

  test('a day still to come, or years ago, is not taken', () => {
    expect(read('Rs.100 credited on 2027-01-05 from RAVI')?.occurredOn).toBeNull();
    expect(read('Rs.100 credited on 2019-01-05 from RAVI')?.occurredOn).toBeNull();
  });
});

test('a paste of several messages is split into each message', () => {
  const credit = 'Rs.500.00 credited to your a/c XX1234 on 14-12-26 from RAVI KUMAR';
  const debit = 'INR 1,250 debited from A/c XX99 on 03Dec26 to SRI TEXTILES.';
  expect(splitMessages(`${credit}\n\n${debit}\n`)).toEqual([credit, debit]);
  expect(splitMessages(`${credit}\n${debit}`)).toEqual([credit, debit]);
  // One message over two lines stays one message.
  expect(splitMessages('Rs.500.00 credited to your a/c\nXX1234 from RAVI')).toEqual([
    'Rs.500.00 credited to your a/c XX1234 from RAVI',
  ]);
});
