'use strict';

const StudioCatalog = (() => {
  const kinds = Object.freeze({
    breaker: Object.freeze({name:'Автомат', prefix:'QF', color:'blue'}),
    rcd: Object.freeze({name:'УЗО', prefix:'QD', color:'teal'}),
    rcbo: Object.freeze({name:'Дифавтомат', prefix:'QFD', color:'teal'}),
    contactor: Object.freeze({name:'Контактор', prefix:'KM', color:'violet'}),
    relay: Object.freeze({name:'Реле', prefix:'KA', color:'amber'}),
    meter: Object.freeze({name:'Счётчик', prefix:'PI', color:'violet'}),
    busbar: Object.freeze({name:'Шина', prefix:'X', color:'gray'}),
    terminal: Object.freeze({name:'Клеммник', prefix:'XT', color:'gray'}),
  });

  // Дополнительные типы без проверенных карточек производителя.
  // Они доступны для размещения и для оборудования, которое вводит пользователь.
  const customKinds = Object.freeze({
    spd: Object.freeze({name:'УЗИП', prefix:'F', color:'amber'}),
    fuse: Object.freeze({name:'Предохранитель', prefix:'FU', color:'amber'}),
    afdd: Object.freeze({name:'Защита от дуги', prefix:'QA', color:'amber'}),
    voltageRelay: Object.freeze({name:'Реле напряжения', prefix:'KV', color:'amber'}),
    phaseRelay: Object.freeze({name:'Реле контроля фаз', prefix:'KP', color:'amber'}),
    starter: Object.freeze({name:'Пускатель', prefix:'KM', color:'violet'}),
    impulseRelay: Object.freeze({name:'Импульсное реле', prefix:'KI', color:'violet'}),
    timeRelay: Object.freeze({name:'Реле времени', prefix:'KT', color:'violet'}),
    thermostat: Object.freeze({name:'Терморегулятор', prefix:'ST', color:'violet'}),
    plc: Object.freeze({name:'ПЛК', prefix:'A', color:'violet'}),
    smartHome: Object.freeze({name:'Модуль умного дома', prefix:'U', color:'violet'}),
    button: Object.freeze({name:'Кнопка', prefix:'SB', color:'violet'}),
    lamp: Object.freeze({name:'Индикатор', prefix:'HL', color:'violet'}),
    ats: Object.freeze({name:'АВР', prefix:'QF', color:'teal'}),
    manualTransfer: Object.freeze({name:'Переключатель резерва', prefix:'QS', color:'teal'}),
    ammeter: Object.freeze({name:'Измеритель', prefix:'PA', color:'teal'}),
    ct: Object.freeze({name:'Трансформатор тока', prefix:'TA', color:'teal'}),
    psu: Object.freeze({name:'Блок питания', prefix:'G', color:'teal'}),
    transformer: Object.freeze({name:'Трансформатор', prefix:'T', color:'teal'}),
    ups: Object.freeze({name:'ИБП', prefix:'G', color:'teal'}),
    vfd: Object.freeze({name:'Частотный преобразователь', prefix:'U', color:'teal'}),
    distributionBlock: Object.freeze({name:'Распределительный блок', prefix:'XD', color:'gray'}),
    combBus: Object.freeze({name:'Гребенчатая шина', prefix:'X', color:'gray'}),
    grommet: Object.freeze({name:'Кабельный ввод', prefix:'', color:'gray'}),
    endStop: Object.freeze({name:'Ограничитель', prefix:'', color:'gray'}),
    // Позиции импортированного каталога Schneider Electric: розетки, рамки, выключатели
    // и прочие изделия с сайта. Ширина условная, пока не задана по паспорту.
    accessory: Object.freeze({name:'Электроустановочное изделие', prefix:'XA', color:'gray'}),
  });

  // Schematic endpoints express only project links; they are not manufacturer terminal maps.
  function device(kind, width, pinCount, data = {}) {
    const spec = kinds[kind] || customKinds[kind];
    return Object.freeze({
      ...spec, kind, width, brand:'', sku:'', source:'', status:'template',
      ...data,
      pins:Object.freeze(Array.from({length:pinCount}, (_, index) => 'P' + (index + 1))),
      pinStatus:'schematic',
    });
  }

  function verified(kind, width, pins, data) {
    return device(kind, width, pins, {status:'documented', checked:'2026-12-08', ...data});
  }

  function breakerRows(prefix, brand, family, source, rows, pitch, omitted = '') {
    return Object.fromEntries(rows.filter(([, , , , sku]) => sku !== omitted).map(
      ([poles, width, curve, current, sku, page]) => {
        const rating = poles + ' · ' + curve + current;
        const reference = typeof family === 'function' ? family(poles) : family;
        const name = reference + ' ' + rating;
        return [prefix + sku, verified('breaker',width,width * 2,{
          name, brand, sku, rating, widthMm:Number((width * pitch).toFixed(1)), source:source + '#page=' + page,
        })];
      }));
  }

  const abbBreakerRows = [1,2,3,4].flatMap(width => ['B','C'].flatMap(curve =>
    [6,10,16,20,25,32,40,50,63,80,100].map(current => [
      width + 'P',width,curve,current,
      '2CDS25' + width + '001R0' + (current === 100 ? '82' : String(current).padStart(2,'0')) + (curve === 'B' ? '5' : '4'),7,
    ])));
  const schneiderBreakerRows = [1,2,3,4].flatMap(width => ['B','C'].flatMap(curve =>
    [1,2,4,6,10,16,20,25,32,40,50,63].map(current => [
      width + 'P',width,curve,current,
      'A9F7' + (curve === 'B' ? '3' : '4') + width + String(current).padStart(2,'0'),width <= 2 ? 9 : 10,
    ])));
  // C, B, D follow the manufacturer's column order. Explicit references preserve numbering exceptions.
  const dekraftBreakerRows = [
      ['1P',1,7,[
        [1,11049,11001,11097],
        [2,11050,11002,11098],
        [3,11051,11003,11099],
        [4,11149,11145,11153],
        [5,11150,11146,11154],
        [6,11052,11004,11100],
        [8,11151,11147,11155],
        [10,11053,11005,11101],
        [13,11152,11148,11156],
        [16,11054,11006,11102],
        [20,11055,11007,11103],
        [25,11056,11008,11104],
        [32,11057,11009,11105],
        [40,11058,11010,11106],
        [50,11059,11011,11107],
        [63,11060,11012,11108],
      ]],
      ['1P+N',2,7,[
        [10,11180,11164,11196],
        [13,11181,11165,11197],
        [16,11182,11166,11198],
        [20,11183,11167,11199],
        [25,11184,11168,11200],
        [32,11185,11169,11201],
        [40,11186,11170,11202],
        [50,11187,11171,11203],
        [63,11188,11172,11204],
      ]],
      ['2P',2,7,[
        [1,11061,11013,11109],
        [2,11062,11014,11110],
        [3,11063,11015,11111],
        [4,11209,11205,11213],
        [5,11210,11206,11214],
        [6,11064,11016,11112],
        [8,11211,11207,11215],
        [10,11065,11017,11113],
        [13,11212,11208,11216],
        [16,11066,11018,11114],
        [20,11067,11019,11115],
        [25,11068,11020,11116],
        [32,11069,11021,11117],
        [40,11070,11022,11118],
        [50,11071,11023,11119],
        [63,11072,11024,11120],
      ]],
      ['3P',3,8,[
        [1,11073,11025,11121],
        [2,11074,11026,11122],
        [3,11075,11027,11123],
        [4,11221,11217,11225],
        [5,11222,11218,11226],
        [6,11076,11028,11124],
        [8,11223,11219,11227],
        [10,11077,11029,11125],
        [13,11224,11220,11228],
        [16,11078,11030,11126],
        [20,11079,11031,11127],
        [25,11080,11032,11128],
        [32,11081,11033,11129],
        [40,11082,11034,11130],
        [50,11083,11035,11131],
        [63,11084,11036,11132],
      ]],
      ['3P+N',4,8,[
        [10,11252,11236,11268],
        [13,11253,11237,11269],
        [16,11254,11238,11270],
        [20,11255,11239,11271],
        [25,11256,11240,11272],
        [32,11257,11241,11273],
        [40,11258,11242,11274],
        [50,11259,11243,11275],
        [63,11260,11244,11276],
      ]],
      ['4P',4,8,[
        [1,11085,11037,11133],
        [2,11086,11038,11134],
        [3,11087,11039,11135],
        [4,11281,11277,11285],
        [5,11282,11278,11286],
        [6,11088,11040,11136],
        [8,11283,11279,11287],
        [10,11089,11041,11137],
        [13,11284,11280,11288],
        [16,11090,11042,11138],
        [20,11091,11043,11139],
        [25,11092,11044,11140],
        [32,11093,11045,11141],
        [40,11094,11046,11142],
        [50,11095,11047,11143],
        [63,11096,11048,11144],
      ]],
  ].flatMap(([poles,width,page,currents]) => currents.flatMap(([current,c,b,d]) =>
    [['C',c],['B',b],['D',d]].map(([curve,sku]) => [poles,width,curve,current,sku + 'DEK',page])));

  const iekBreakerRows = [1,2,3].flatMap(width =>
    [6,10,16,20,25,32,40,50,63].map(current => [
      width + 'P',width,'C',current,'MVA20-' + width + '-' + String(current).padStart(3,'0') + '-C',48,
    ]));

  const abbS200 = breakerRows('abb','ABB',poles=>'S20'+poles[0],
    'https://library.e.abb.com/public/b37405320bb34858ac89721227f1d29e/2016_Elektrooborudovanie.pdf',
    abbBreakerRows,17.5,'2CDS251001R0164');
  const schneiderIC60N = breakerRows('se','Schneider Electric','Acti9 iC60N',
    'https://download.se.com/doc/CATIL2023/Schneider%20Electric%20Catalog%202023.pdf',
    schneiderBreakerRows,18,'A9F74116');
  const dekraftVA101 = breakerRows('dek','DEKraft','ВА-101',
    'https://file.dek.ru/67372cd84f43a.pdf',dekraftBreakerRows,18,'11054DEK');
  const iekKarat = breakerRows('iek','IEK','KARAT ВА47-29',
    'https://www.iek.ru/upload/iblock/e58/c0501q64qq1rtjxtifywsg44d26hak9x/Modulnoe-oborudovanie_GK_web-_1_.pdf',
    iekBreakerRows,17.8);

  const abbDS201 = Object.fromEntries([
    [6,1064],[8,1084],[10,1104],[13,1134],[16,1164],[20,1204],[25,1254],[32,1324],[40,1404],
  ].map(([current,suffix]) => {
    const sku = '2CSR255140R' + suffix;
    return ['abb' + sku,verified('rcbo',2,4,{
      name:'DS201 C' + current + ' A30', brand:'ABB', sku, widthMm:35, rating:'1P+N · C' + current + ' · 30 мА · A',
      source:'https://library.e.abb.com/public/5460c0ad054846feb5b301c8758b5c0a/ABB_Pristroje%20na%20DIN-listu_CompactHome_katEN12.pdf#page=83',
    })];
  }));

  const schneiderMeters = Object.fromEntries([
    [3100,5],[3110,5],[3115,5],[3135,5],[3155,5],[3165,5],[3175,5],
    [3200,5],[3210,5],[3215,5],[3235,5],[3250,5],[3255,5],[3265,5],[3275,5],
    [3300,7],[3310,7],[3335,7],[3350,7],[3355,7],[3365,7],[3375,7],
  ].map(([type,width]) => {
    const sku = 'A9MEM' + type;
    return ['se' + sku,verified('meter',width,4,{
      name:'Acti9 iEM' + type, brand:'Schneider Electric', sku, widthMm:width * 18,
      source:'https://iportal.se.com/Contents/docs/SQD-METSECT5MD080_CATALOGUE.PDF#page=38',
    })];
  }));

  // Объект не заморожен: пользователь может добавить своё оборудование на сеанс и в браузер.
  const devices = ({
    breaker:device('breaker',1,2),
    rcd:device('rcd',2,4),
    rcbo:device('rcbo',2,4),
    contactor:device('contactor',2,6),
    relay:device('relay',2,5),
    meter:device('meter',4,4),
    busbar:device('busbar',3,6),
    terminal:device('terminal',1,2),
    spd:device('spd',2,2),
    fuse:device('fuse',1,2),
    afdd:device('afdd',2,2),
    voltageRelay:device('voltageRelay',1,2),
    phaseRelay:device('phaseRelay',1,2),
    starter:device('starter',2,6),
    impulseRelay:device('impulseRelay',1,4),
    timeRelay:device('timeRelay',1,4),
    thermostat:device('thermostat',2,4),
    plc:device('plc',4,8),
    smartHome:device('smartHome',2,4),
    button:device('button',1,2),
    lamp:device('lamp',1,2),
    ats:device('ats',4,8),
    manualTransfer:device('manualTransfer',3,6),
    ammeter:device('ammeter',1,4),
    ct:device('ct',1,4),
    psu:device('psu',2,4),
    transformer:device('transformer',3,6),
    vfd:device('vfd',4,8),
    distributionBlock:device('distributionBlock',2,8),
    combBus:device('combBus',3,6),
    grommet:device('grommet',1,2),
    endStop:device('endStop',1,2),
    abbS201C16:verified('breaker',1,2,{
      name:'S201-C16', brand:'ABB', sku:'2CDS251001R0164', widthMm:17.5, rating:'1P · C16',
      source:'https://catalogo-generale.abb.com/interruttori-magnetotermici/interruttori-magnetotermici/S464406',
    }),
    // Проверено по карточкам производителей 10.12.2026.
    legrand407670:verified('breaker',1,2,{
      name:'DX3 1P C16 6 kA', brand:'Legrand', sku:'407670', widthMm:17.5, rating:'1P · C16',
      source:'https://www.legrand.com/ecatalogue/en/catalog/products/mcb-dx3-6000a-1-pole-16a-curve-407670',
    }),
    hagerMC116A:verified('breaker',1,2,{
      name:'MC116A 1P 6 kA C16', brand:'Hager', sku:'MC116A', widthMm:17.5, rating:'1P · C16',
      source:'https://hager.com/intl-en/products/information/mc116a-mcb-1p-6ka-c-16a-1m',
    }),
    eaton242206:verified('breaker',1,2,{
      name:'PLS6/M PLSM-C16-MW', brand:'Eaton', sku:'242206', widthMm:17.5, rating:'1P · C16',
      source:'https://www.eaton.com/us/en-us/skuPage.242206.pdf',
    }),
    seA9F74116:verified('breaker',1,2,{
      name:'Acti9 iC60N', brand:'Schneider Electric', sku:'A9F74116', widthMm:18, rating:'1P · C16',
      source:'https://eshop.se.com/sg/ic60n-miniature-circuit-breaker-1p-16a-c-curve-a9f74116.html',
    }),
    iekUIVA201016C:verified('breaker',1,2,{
      name:'UNION ВА47-29', brand:'IEK', sku:'UI-VA20-1-016-C', rating:'1P · C16 · 4,5 кА',
      source:'https://www.iek.ru/products/catalog/modulnoe_oborudovanie/modulnoe_oborudovanie_union/modulnye_avtomaticheskie_vyklyuchateli_union/modulnye_avtomaticheskie_vyklyuchateli_va47_29/modulnye_avtomaticheskie_vyklyuchateli_va47_29_khar_ka_c/avtomaticheskiy_vyklyuchatel_va47_29_1p_c_16a_4_5ka_union_iek',
    }),
    ekfM634116C:verified('breaker',1,2,{
      name:'PROxima ВА 47-63N', brand:'EKF', sku:'M634116C', rating:'1P · C16 · 4,5 кА',
      source:'https://ekfgroup.com/ru/catalog/products/avtomaticheskij-vyklyuchatel-1p-16a-c-4-5ka-va-47-63n-ekf-proxima',
    }),
    dek11054DEK:verified('breaker',1,2,{
      name:'ВА-101', brand:'DEKraft', sku:'11054DEK', widthMm:18, rating:'1P · C16 · 4,5 кА',
      source:'https://www.dek.ru/tovar/11054DEK',
      evidence:'Каталог «Выключатели автоматические серии ВА-101 4.5 кА» в документах карточки.',
    }),
    abbF202A:verified('rcd',2,4,{
      name:'F202 A-40/0,03', brand:'ABB', sku:'2CSF202101R1400', widthMm:35,
      rating:'2P · 40 А · 30 мА · A',
      source:'https://library.e.abb.com/public/b37405320bb34858ac89721227f1d29e/2016_Elektrooborudovanie.pdf#page=8',
    }),
    seA9D34616:verified('rcbo',2,4,{
      name:'Acti9 iDPNa Vigi', brand:'Schneider Electric', sku:'A9D34616', widthMm:36,
      rating:'1P+N · C16 · 30 мА · AC', lifecycle:'Архивная серия в отдельных регионах',
      source:'https://eshop.se.com/sa/acti9-idpna-vigi-1pn-16a-c-30ma-ac-rcbo-a9d34616.html',
    }),
    abbESB2020N06:verified('contactor',1,6,{
      name:'ESB20-20N-06', brand:'ABB', sku:'1SBE121111R0620', widthMm:18, rating:'2 НО · 20 А (AC-1)',
      source:'https://catalogo-generale.abb.com/contattori-modulari/contattori-modulari/ESB20-20N-06',
    }),
    seA9MEM3150:verified('meter',5,4,{
      name:'Acti9 iEM3150', brand:'Schneider Electric', sku:'A9MEM3150', widthMm:90, rating:'63 А · Modbus',
      source:'https://www.se.com/nl/en/product/A9MEM3150/iem3150-energy-meter-63-a-modbus/',
    }),
    wago857304:verified('relay',1,5,{
      name:'Релейный модуль 857-304', brand:'WAGO', sku:'857-304', widthMm:6, rating:'24 В DC · 1 перекидной контакт',
      source:'https://www.wago.com/ae/relay-and-optocoupler-modules/relay-module/p/857-304',
      status:'rounded', evidence:'В эскизе занимает одну целую ячейку, физическая ширина 6 мм.',
    }),
    // Schneider Electric Linergy TR: винтовые проходные и PE-клеммники.
    // Габариты и токи — из каталога Linergy (9080CT1301, D12000156839477).
    seTrv22:verified('terminal',1,2,{
      name:'Linergy TR NSYTRV22 2,5 мм²', brand:'Schneider Electric', sku:'NSYTRV22', widthMm:5.2,
      rating:'2,5 мм² · 24 А · 1000 В', dims:{height:47.5, depth:47.7}, terminalSection:4,
      terminalSections:{rigid:[0.14,4], flexible:[0.14,4], ferrule:[0.2,2.5]},
      torque:0.6, torqueRange:[0.5,0.6], stripLength:9, conductorsPerTerminal:1,
      terminalMaterial:'copper', terminalType:'винтовая, один проводник сверху или снизу', busbar:true,
      passportSource:'https://iportal.se.com/Contents/docs/SQD-TERMINAL%20BLOCKS%20BROCHURE.PDF#page=24',
      passportDate:'2026-12-14',
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      status:'rounded', evidence:'Ширина 5,2 мм; в эскизе одна ячейка 17,5 мм. Сечения и момент — по каталогу Linergy TR.',
    }),
    seTrv42:verified('terminal',1,2,{
      name:'Linergy TR NSYTRV42 4 мм²', brand:'Schneider Electric', sku:'NSYTRV42', widthMm:6.2,
      rating:'4 мм² · 32 А · 1000 В', dims:{height:47.5, depth:47.7}, terminalSection:6,
      terminalSections:{rigid:[0.14,6], flexible:[0.14,6], ferrule:[0.2,4]},
      torque:0.8, torqueRange:[0.6,0.8], stripLength:9, conductorsPerTerminal:1,
      terminalMaterial:'copper', terminalType:'винтовая, один проводник сверху или снизу', busbar:true,
      passportSource:'https://iportal.se.com/Contents/docs/SQD-TERMINAL%20BLOCKS%20BROCHURE.PDF#page=24',
      passportDate:'2026-12-14',
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      status:'rounded', evidence:'Ширина 6,2 мм; в эскизе одна ячейка 17,5 мм. Сечения и момент — по каталогу Linergy TR.',
    }),
    seTrv62:verified('terminal',1,2,{
      name:'Linergy TR NSYTRV62 6 мм²', brand:'Schneider Electric', sku:'NSYTRV62', widthMm:8.2,
      rating:'6 мм² · 41 А · 1000 В', dims:{height:47.5, depth:47.7}, terminalSection:10,
      terminalSections:{rigid:[0.2,10], flexible:[0.2,10], ferrule:[0.2,6]},
      torque:1.8, torqueRange:[1.5,1.8], stripLength:10, conductorsPerTerminal:1,
      terminalMaterial:'copper', terminalType:'винтовая, один проводник сверху или снизу', busbar:true,
      passportSource:'https://iportal.se.com/Contents/docs/SQD-TERMINAL%20BLOCKS%20BROCHURE.PDF#page=24',
      passportDate:'2026-12-14',
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      status:'rounded', evidence:'Ширина 8,2 мм; в эскизе одна ячейка 17,5 мм. Сечения и момент — по каталогу Linergy TR.',
    }),
    seTrv44:verified('terminal',1,4,{
      name:'Linergy TR NSYTRV44 4 мм², 4 контакта', brand:'Schneider Electric', sku:'NSYTRV44', widthMm:6.2,
      rating:'4 мм² · 32 А · 4 контакта', dims:{height:47.5, depth:47.7}, terminalSection:6,
      terminalSections:{rigid:[0.14,6], flexible:[0.14,6], ferrule:[0.2,4]},
      torque:0.8, torqueRange:[0.6,0.8], stripLength:9, conductorsPerTerminal:1,
      terminalMaterial:'copper', terminalType:'винтовая, четыре контакта', busbar:true,
      passportSource:'https://iportal.se.com/Contents/docs/SQD-TERMINAL%20BLOCKS%20BROCHURE.PDF#page=24',
      passportDate:'2026-12-14',
      source:'https://www.se.com/us/en/product/NSYTRV44/',
      status:'rounded', evidence:'Ширина ряда 6,2 мм по каталогу Linergy.',
    }),
    seTrv22pe:verified('terminal',1,2,{
      name:'Linergy TR NSYTRV22PE PE 2,5 мм²', brand:'Schneider Electric', sku:'NSYTRV22PE', widthMm:5.2,
      rating:'2,5 мм² · PE', dims:{height:47.5, depth:47.7}, terminalSection:4,
      terminalSections:{rigid:[0.14,4], flexible:[0.14,4], ferrule:[0.2,2.5]},
      torque:0.6, torqueRange:[0.5,0.6], stripLength:9, conductorsPerTerminal:1,
      terminalMaterial:'copper', terminalType:'винтовая, PE, один проводник сверху или снизу', busbar:true,
      passportSource:'https://iportal.se.com/Contents/docs/SQD-TERMINAL%20BLOCKS%20BROCHURE.PDF#page=24',
      passportDate:'2026-12-14',
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      status:'rounded', evidence:'Ширина 5,2 мм; PE-клемма. Жёсткий и гибкий 0,14–4 мм², с НШВИ 0,2–2,5 мм², 0,5–0,6 Н·м, зачистка 9 мм.',
    }),
    seTrv42pe:verified('terminal',1,2,{
      name:'Linergy TR NSYTRV42PE PE 4 мм²', brand:'Schneider Electric', sku:'NSYTRV42PE', widthMm:6.2,
      rating:'4 мм² · PE', dims:{height:47.5, depth:47.7}, terminalSection:6,
      terminalSections:{rigid:[0.14,6], flexible:[0.14,6], ferrule:[0.2,4]},
      torque:0.8, torqueRange:[0.6,0.8], stripLength:9, conductorsPerTerminal:1,
      terminalMaterial:'copper', terminalType:'винтовая, PE, один проводник сверху или снизу', busbar:true,
      passportSource:'https://iportal.se.com/Contents/docs/SQD-TERMINAL%20BLOCKS%20BROCHURE.PDF#page=24',
      passportDate:'2026-12-14',
      source:'https://www.se.com/us/en/product/NSYTRV42PE/',
      status:'rounded', evidence:'Ширина 6,2 мм; PE-клемма.',
    }),
    seTrv62pe:verified('terminal',1,2,{
      name:'Linergy TR NSYTRV62PE PE 6 мм²', brand:'Schneider Electric', sku:'NSYTRV62PE', widthMm:8.2,
      rating:'6 мм² · PE', dims:{height:47.5, depth:47.7}, terminalSection:10,
      terminalSections:{rigid:[0.2,10], flexible:[0.2,10], ferrule:[0.2,6]},
      torque:1.8, torqueRange:[1.5,1.8], stripLength:10, conductorsPerTerminal:1,
      terminalMaterial:'copper', terminalType:'винтовая, PE, один проводник сверху или снизу', busbar:true,
      passportSource:'https://iportal.se.com/Contents/docs/SQD-TERMINAL%20BLOCKS%20BROCHURE.PDF#page=24',
      passportDate:'2026-12-14',
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      status:'rounded', evidence:'Ширина 8,2 мм; PE-клемма. Жёсткий и гибкий 0,2–10 мм², с НШВИ 0,2–6 мм², 1,5–1,8 Н·м, зачистка 10 мм.',
    }),
    // Гребенчатая шина Acti9: ширина 220 мм и 12 модулей по паспорту A9XPH112.
    seA9XPH112:verified('busbar',2,6,{
      name:'Гребенчатая шина Acti9 A9XPH112, 1L, 12 модулей', brand:'Schneider Electric', sku:'A9XPH112',
      widthMm:220, rating:'1L · 12 модулей · 100 А · 415 В',
      source:'https://www.se.com/us/en/product/A9XPH112', checked:'2026-12-13',
      evidence:'Высота и глубина в паспорте не указаны — для компоновки ширина подтверждена.',
    }),
    seTrv42sc:verified('terminal',1,2,{
      name:'Linergy TR NSYTRV42SC с размыкателем 4 мм²', brand:'Schneider Electric', sku:'NSYTRV42SC', widthMm:6.2,
      rating:'4 мм² · 20 А · 500 В · размыкатель', dims:{height:49.1, depth:57.8}, terminalSection:6,
      terminalSections:{rigid:[0.14,6], flexible:[0.14,6], ferrule:[0.2,4]},
      torque:0.8, torqueRange:[0.6,0.8], stripLength:9, conductorsPerTerminal:1,
      terminalMaterial:'copper', terminalType:'винтовая, с размыкателем', busbar:true,
      passportSource:'https://iportal.se.com/Contents/docs/SQD-TERMINAL%20BLOCKS%20BROCHURE.PDF#page=24',
      passportDate:'2026-12-14',
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      status:'rounded', evidence:'Ширина 6,2 мм, длина 57,8 мм по каталогу.',
    }),
    wago20021201:verified('terminal',1,2,{
      name:'Проходная клемма TOPJOB S', brand:'WAGO', sku:'2002-1201', widthMm:5.2, rating:'2 зажима',
      source:'https://www.wago.com/gb/rail-mount-terminal-blocks/2-conductor-through-terminal-block/p/2002-1201',
      status:'rounded', evidence:'В эскизе занимает одну целую ячейку, физическая ширина 5,2 мм.',
    }),
    iekYNN10698DK07:verified('busbar',4,8,{
      name:'Шина N ШНИ-6×9-8-Д-С', brand:'IEK', sku:'YNN10-69-8D-K07', widthMm:66, rating:'8 отверстий',
      source:'https://www.iek.ru/upload/pictures/katalogi/ru_ru/4-catalog_korpusa.pdf#page=186',
      status:'rounded', evidence:'66 мм по каталогу 2021 г. В более раннем каталоге указано 68 мм. В эскизе зарезервированы 4 ячейки.',
    }),
    ekfM634325C:verified('breaker',3,6,{
      name:'PROxima ВА 47-63N 3P C25',brand:'EKF',sku:'M634325C',rating:'3P · C25 · 4,5 кА',
      source:'https://ekfgroup.com/ru/catalog/products/avtomaticheskij-vyklyuchatel-3p-25a-c-4-5ka-va-47-63n-ekf-proxima',
    }),
    iekUIDV212063030:verified('rcd',2,4,{
      name:'UNION ВД1-63 2P 63 А',brand:'IEK',sku:'UI-DV21-2-063-030',rating:'2P · 63 А · 30 мА · A',
      source:'https://www.iek.ru/products/catalog/modulnoe_oborudovanie/modulnoe_oborudovanie_union/ustroystva_differentsialnoy_zashchity_union/vyklyuchateli_differentsialnye_vd_uzo/vyklyuchateli_differentsialnogo_toka_uzo_vd1_63_tip_a_6ka/vyklyuchatel_differentsialnogo_toka_uzo_vd1_63_2p_63a_30ma_6ka_tip_a_union_iek',
    }),
    hagerCDA240D:verified('rcd',2,4,{
      name:'CDA240D',brand:'Hager',sku:'CDA240D',widthMm:35,rating:'1P+N · 40 А · 30 мА · A',
      source:'https://hager.com/de/katalog/produkt/cda240d-fi-schalter-1p-n-6ka-40a-30ma-typ-a',
    }),
    dek15184DEK:verified('rcbo',6,8,{
      name:'ДИФ-101 3P+N C16',brand:'DEKraft',sku:'15184DEK',widthMm:99,rating:'3P+N · C16 · 30 мА · AC',
      source:'https://www.dek.ru/tovar/15184DEK',
      status:'rounded',evidence:'Производитель указывает 5,5 модуля; эскиз резервирует 6 ячеек.',
    }),
    dek15148DEK:verified('rcbo',4,4,{
      name:'ДИФ-101 2P C16 OV',brand:'DEKraft',sku:'15148DEK',widthMm:63,rating:'2P · C16 · 30 мА · AC',
      source:'https://www.dek.ru/tovar/15148DEK',
      status:'rounded',evidence:'Производитель указывает 3,5 модуля; эскиз резервирует 4 ячейки.',
    }),
    dek15160DEK:verified('rcbo',3,4,{
      name:'ДИФ-101 1P+N C32',brand:'DEKraft',sku:'15160DEK',widthMm:45,rating:'1P+N · C32 · 30 мА · AC',
      source:'https://www.dek.ru/tovar/15160DEK',
      status:'rounded',evidence:'Производитель указывает 2,5 модуля; эскиз резервирует 3 ячейки.',
    }),
    ...abbS200,
    ...schneiderIC60N,
    ...dekraftVA101,
    ...iekKarat,
    ...abbDS201,
    ...schneiderMeters,
  });

  // Паспортные данные применяются только к точному артикулу.
  // Документ должен относиться к этому артикулу. Наследование по серии запрещено:
  // иначе параметры одного изделия получают карточки, где их никто не проверял.
  // Поля одной серии (ABB S200, Schneider iC60N, iEM) поэтому здесь не заполняются.
  //
  // Состояние поля: значение — подтверждено документом артикула;
  // null — нет данных; 'н/п' — параметр неприменим (например, наконечник у шины).
  const NA = 'н/п';
  const PASSPORT_FIELDS = Object.freeze([
    ['dims.width','ширина, мм'], ['dims.height','высота, мм'], ['dims.depth','глубина, мм'],
    ['conductor.material','материал проводника'],
    ['conductor.rigid','сечение жёсткого проводника'],
    ['conductor.flexible','сечение гибкого проводника'],
    ['conductor.ferrule','сечение проводника с наконечником'],
    ['conductor.ferruleDouble','сечение двух проводников с двойным наконечником'],
    ['conductor.twinRigid','сечение двух жёстких проводников без наконечника'],
    ['conductor.twinFlexible','сечение двух гибких проводников без наконечника'],
    ['conductor.perTerminal','проводников в клемме'],
    ['torque','момент затяжки'], ['stripLength','длина зачистки'],
    ['terminalType','тип клеммы'], ['busbar','соединительная шина'],
    ['temperatures','рабочая температура'],
    ['losses','тепловые потери'],
    ['breaking.icn','Icn'], ['breaking.icu','Icu'], ['breaking.ics','Ics'],
  ]);
  const skuPassports = {
    // A9F74116: карточка изделия Acti9 iC60N 1P C16 и паспорт характеристик.
    // Жёсткий провод 1–25 мм², гибкий — 1–16 мм², с наконечником — 1–16 мм².
    // Один общий предел для всех типов проводника неверен.
    A9F74116: {
      brand:'Schneider Electric',
      doc:'https://www.se.com/hk/en/product/A9F74116/miniature-circuit-breaker-mcb-acti9-ic60n-1p-16a-c-curve-6000a-iec-en-608981-10ka-iec-en-609472',
      date:'2026-12-13', dims:{width:18, height:85, depth:78.5},
      torque:2, stripLength:14,
      conductor:{material:'copper', rigid:[1,25], flexible:[1,16], ferrule:[1,16],
        ferruleDouble:null, twin:null, perTerminal:1},
      terminalType:'винтовая, один проводник сверху или снизу', busbar:true,
      temperatures:{operation:'-35…70 °C', storage:'-40…85 °C'}, losses:null,
      breaking:{icn:{value:6, unit:'кА', voltage:'230 В AC', standard:'IEC/EN 60898-1'},
        icu:{value:10, unit:'кА', voltage:'220…240 В AC', standard:'IEC/EN 60947-2'}, ics:null},
      standard:'IEC/EN 60898-1, IEC/EN 60947-2',
    },
    // A9F74363: паспорт артикула, стр. 2. Момент 3,5 Н·м.
    // Жёсткий провод 1–35 мм², гибкий — 1–25 мм². Один предел для обоих типов неверен.
    // Габаритов высоты и глубины в документе нет.
    A9F74363: {
      brand:'Schneider Electric',
      doc:'https://solarshop.baywa-re.lv/se/documents/schneider-electric-miniature-circuit-breaker-mcb-a9f74363-3606480079719-0/199/185.pdf',
      date:'2026-12-13', torque:3.5,
      conductor:{material:'copper', rigid:[1,35], flexible:[1,25], ferrule:null, perTerminal:null},
      standard:'IEC/EN 60898-1',
    },
    // A9MEM3150: паспорт счётчика.
    A9MEM3150: {
      brand:'Schneider Electric',
      doc:'https://iportal2.schneider-electric.com/Contents/docs/SQD-A9MEM3150_DATASHEET.PDF',
      date:'2026-12-13', dims:{height:95, depth:69}, torque:null,
      conductor:null, standard:'IEC 62053-21',
    },
    // A9MEM3355: 126 × 103,2 × 69,3 мм по паспорту, стр. 2. Габариты A9MEM3150 не подходят.
    A9MEM3355: {
      brand:'Schneider Electric',
      doc:'https://iportal.se.com/Contents/docs/SQD-A9MEM3355_DATASHEET.PDF',
      date:'2026-12-13', widthMm:126, dims:{height:103.2, depth:69.3}, standard:'IEC 62053-21',
    },
  };
  for (const [key, spec] of Object.entries(devices)) {
    const passport = spec.sku ? skuPassports[String(spec.sku).toUpperCase()] : null;
    if (!passport) continue;
    // Паспорт не применяется, если он записан для другого производителя или артикула.
    if (passport.brand && spec.brand && passport.brand !== spec.brand) continue;
    const {doc, date, standard, brand, sku, ...fields} = passport;
    const clean = Object.fromEntries(Object.entries(fields).filter(([, value]) =>
      value !== null && value !== undefined));
    const conductor = passport.conductor ? passport.conductor : null;
    devices[key] = {...spec, ...clean,
      ...(conductor ? {terminalSections:{rigid:conductor.rigid, flexible:conductor.flexible,
        ferrule:conductor.ferrule, ferruleDouble:conductor.ferruleDouble ?? null,
        ...(conductor.twin ? {twin:{rigid:conductor.twin.rigid,
          flexible:conductor.twin.flexible}} : {})}, terminalMaterial:conductor.material,
        conductorsPerTerminal:conductor.perTerminal} : {}),
      passportSource:doc, passportDate:date,
      ...(standard ? {standard} : {})};
  }

  // Документы серии: только ссылка для чтения. Значения из них не переносятся
  // в карточки артикулов: у каждой модификации свои клеммы и момент затяжки.
  const groupDocs = Object.freeze({
    'ABB S200': {doc:'https://library.e.abb.com/public/b86147b1f6d44f0d892a8b3811d3456b/Busbar-------S200------------.pdf',
      date:'2026-12-13', note:'Таблица серии S200 / S200M: клеммы, момент, габариты полюса.'},
    'Acti9 iC60N': {doc:'https://download.se.com/doc/CATIL2023/Schneider%20Electric%20Catalog%202023.pdf',
      date:'2026-12-13', note:'Каталог Acti9. Общие таблицы серии в паспорт артикула не переносятся.'},
    'Acti9 iEM': {doc:'https://iportal.se.com/Contents/docs/SQD-METSECT5MD080_CATALOGUE.PDF',
      date:'2026-12-13', note:'Каталог счётчиков iEM. Габариты у моделей разные.'},
  });

  // Групповой паспорт: применяется только к явно перечисленным артикулам, когда
  // документ производителя даёт одно значение для всей перечисленной группы.
  // Для ABB это таблица серии S200 (6 кА): клемма twin, момент 2,8 Н·м,
  // габарит полюса 88 × 69 × 17,5 мм. Другие модификации сюда не попадают.
  // Номинальный ток и число полюсов закодированы в артикуле 2CDS25<полюса>001R0<ток><кривая>:
  // 4 — кривая C, 5 — кривая B. Это подтверждается таблицей заказа ABB.
  // Номинал берём из карточки: в номере заказа 80 и 100 A закодированы как 08 и 82,
  // поэтому последние цифры номера не годятся как прямой номинал.
  const s200Rating = spec => Number((String(spec.rating || '').match(/(\d+)\s*$/) || [])[1]);
  const s200Poles = spec => Number((String(spec.rating || '').match(/(\d)\s*P/) || [])[1]) ||
    Number(String(spec.sku || '').slice(6, 7));
  const s200Base = {
    brand:'ABB', normative:true,
    date:'2026-12-14',
    // 2CDS25xxxx — S200 6 кА, B и C, 1–4 полюса. S200M (2CDS27xx), S200P (2CDS28xx)
    // и SH200 (2CDS21xx) сюда не входят: у них другие документы и другие значения.
    applies:spec => /^2CDS25\d001R0\d{2}[45]$/.test(String(spec.sku || '')),
  };
  const s200 = {
    ...s200Base, id:'ABB S200',
    doc:'https://library.e.abb.com/public/52804c8f7bf942108577337bfccc06b8/2CDC002180D0203%20%281%29.pdf',
    doc2:'https://library.e.abb.com/public/5eecb35a6e9c483281234e43541d3ae4/9AKK108468A3912_en_9AKK108468A3912_B01_E_B01%20Electrical%20installation%20solutions%20for%20buildings%20part%20B01%20MCBs%20_EN_%20%28PDF%29.pdf',
    // Подгруппа 6–63 A. У 80 и 100 A другая клеммная система — отдельный паспорт.
    applies:spec => s200Base.applies(spec) && s200Rating(spec) <= 63,
    note:'Таблица S200 6 кА (2CDC002180D0203) и таблица клемм (9AKK108468A3912, с. 142). ' +
      'Длина зачистки в документах расходится (10–12 и 12,5 мм), поэтому не заполнена.',
    fields:{
      dims:{height:88, depth:69}, torque:2.8,
      conductor:{material:'copper', rigid:[0.75,35], flexible:[0.75,25], ferrule:null,
        ferruleDouble:[0.75,10], twin:{rigid:[0.75,10], flexible:[0.75,10]}, perTerminal:2},
      terminalType:'цилиндрическая двойная (twin), винт; шина 10 мм²', busbar:true,
      temperatures:{operation:'−25…+55 °C', storage:'−40…+70 °C'},
      standard:'IEC/EN 60898-1, IEC/EN 60947-2',
    },
    // Потери на полюс по таблице ABB, кривые B и C. Icu и Ics — по таблице серии.
    ratingFields:spec => {
      const amps = s200Rating(spec);
      const perPole = {6:2.0, 10:2.1, 16:2.5, 20:2.5, 25:3.2, 32:3.7, 40:4.8, 50:3.25, 63:4.8}[amps];
      const voltage = s200Poles(spec) === 1 ? '230/400 В AC' : '400 В AC';
      return {
        ...(perPole ? {losses:perPole, lossesNote:'на полюс, при номинальном токе'} : {}),
        breaking:{icn:{value:6, unit:'кА', voltage, standard:'IEC/EN 60898-1'},
          icu:{value:10, unit:'кА', voltage:s200Poles(spec) === 1 ? '230 В AC' : '440 В AC',
            standard:'IEC/EN 60947-2'},
          ics:{value:7.5, unit:'кА', voltage, standard:'IEC/EN 60898-1'}},
      };
    },
  };
  // S200 80 A и 100 A: отдельный документ ABB. Другая клемма: 50 мм², 3,0 Н·м,
  // шина 16 мм². Минимум сечения в документе не указан, поэтому диапазон не
  // заполняется: проверка коммутации даёт «недостаточно данных».
  const s200Large = {
    ...s200Base, id:'ABB S200 80–100 A',
    doc:'https://library.e.abb.com/public/be9c52cb77f84c9887a76ccfbe4327dc/Brochure%20S-200%20-%2080A-100A.pdf',
    applies:spec => s200Base.applies(spec) && s200Rating(spec) >= 80,
    note:'Брошюра S200 80–100 A (9AKK108467A1836): 50 мм², 3,0 Н·м, шина 16 мм², ' +
      'габарит 88,8 × 69 × 17,5 мм. Минимум сечения и зачистка не указаны.',
    fields:{
      dims:{height:88.8, depth:69}, torque:3,
      conductor:null, terminalType:'винтовая, до 50 мм²; шина 16 мм²', busbar:true,
      temperatures:{operation:'−25…+55 °C', storage:'−40…+70 °C'},
      breaking:{icn:{value:6, unit:'кА', voltage:'230/400 В AC', standard:'IEC/EN 60898-1'},
        icu:{value:6, unit:'кА', voltage:'230/400 В AC', standard:'IEC/EN 60947-2'},
        ics:{value:6, unit:'кА', voltage:'230/400 В AC', standard:'IEC/EN 60898-1'}},
      standard:'IEC/EN 60898-1, IEC/EN 60947-2',
    },
    ratingFields:spec => ({losses:s200Rating(spec) === 100 ? 9.8 : 8.1,
      lossesNote:'на полюс, при номинальном токе'}),
  };
  // iC60N: каталог Acti9 даёт две строки по номиналу, одинаковые для 1P–4P и кривых B, C, D.
  // До 25 A — 2 Н·м и 1–25/1–16 мм²; от 32 A — 3,5 Н·м и 1–35/1–25 мм².
  // Габарит корпуса 85 × 78,5 мм одинаков; ширина считается по полюсам.
  const ic60 = (id, max, torque, rigid, flexible) => ({
    id, brand:'Schneider Electric', normative:true,
    doc:'https://download.se.com/files?p_Doc_Ref=Acti9_F7_Cat_sep518&p_enDocType=Catalog',
    date:'2026-12-13',
    // Артикулы iC60N: A9F73xx (B), A9F74xx (C), A9F75xx (D), 1–4 полюса.
    applies:spec => {
      if (!/^A9F7[345]\d{2}\d$/.test(String(spec.sku || ''))) return false;
      const amps = Number((String(spec.rating || '').match(/(\d+)\s*$/) || [])[1]);
      return Number.isFinite(amps) && amps <= max;
    },
    note:'Каталог Acti9, таблица присоединения iC60N. Строка «0,5–25 A» / «32–63 A».',
    fields:{
      dims:{height:85, depth:78.5}, torque, stripLength:14,
      conductor:{material:'copper', rigid, flexible, ferrule:flexible, perTerminal:null},
      terminalType:'винтовая, один проводник сверху или снизу', busbar:true,
      temperatures:{operation:'-35…70 °C', storage:'-40…85 °C'},
      breaking:{icn:{value:6, unit:'кА', voltage:'230/400 В AC', standard:'IEC/EN 60898-1'},
        icu:{value:10, unit:'кА', voltage:'220…240 В AC', standard:'IEC/EN 60947-2'}, ics:null},
      standard:'IEC/EN 60898-1, IEC/EN 60947-2',
    },
  });
  // DEKraft ВА-101: руководство по эксплуатации (АО «Систэм Электрик») даёт
  // одно значение для всех артикулов серии: 1–25 мм², 2,5 Н·м, Icn 4500 A.
  const dekraft = {
    id:'DEKraft ВА-101', brand:'DEKraft', normative:true,
    doc:'https://baucenter.ru/upload/iblock/02b/83zlcusb0sga9ivfzzdzuobxga2q37cj/Tekhnicheskoe-opisanie-Vyklyuchatel-avtomaticheskiy-DEKraft-VA_101.pdf',
    date:'2026-12-13',
    // Руководство перечисляет артикулы 11001DEK–11288DEK серии ВА-101.
    applies:spec => spec.kind === 'breaker' && /^11(\d{3})DEK$/.test(String(spec.sku || '')) &&
      Number(String(spec.sku).slice(2, 5)) >= 1 && Number(String(spec.sku).slice(2, 5)) <= 288,
    note:'Руководство ВА-101: сечение 1–25 мм², момент 2,5 Н·м, Icn 4500 A.',
    fields:{
      torque:2.5, conductor:{material:'copper', rigid:[1, 25], flexible:null, ferrule:null, perTerminal:null},
      terminalType:'винтовая', busbar:true, temperatures:{operation:'-40…60 °C'},
      breaking:{icn:{value:4.5, unit:'кА', voltage:'230/400 В AC', standard:'ГОСТ IEC 60898-1'}, icu:null, ics:null},
      standard:'ГОСТ IEC 60898-1',
    },
  };
  // IEK KARAT ВА47-29: паспорт MVA20.001.1.С — 14 мм зачистки, 2 Н·м, 1–25 мм².
  const iek = {
    id:'IEK KARAT ВА47-29', brand:'IEK', normative:true,
    doc:'https://cdn-01.iek.ru/media/original/efc38a282dae17a052bef22372c1088b5209305d6de96883d0c8e79b60f78a9c.pdf',
    date:'2026-12-13',
    applies:spec => spec.kind === 'breaker' && /^MVA20-\d-\d{3}-[BCD]$/.test(String(spec.sku || '')),
    note:'Паспорт ВА47-29: 1–25 мм², 2 Н·м, зачистка 14 мм, шины PIN и FORK.',
    fields:{
      torque:2, stripLength:14,
      conductor:{material:'copper', rigid:[1, 25], flexible:null, ferrule:null, perTerminal:null},
      terminalType:'винтовая', busbar:true,
      breaking:{icn:{value:4.5, unit:'кА', voltage:'230/400 В AC', standard:'IEC/EN 60898-1'}, icu:null, ics:null},
      standard:'ГОСТ IEC 60898-1, EN 60898-1',
    },
  };
  // iEM 3xxx: руководство DOCA0005 (iEM3100 / iEM3200 / iEM3300) даёт для силовых
  // клемм одно значение: провод 16 мм², зачистка 11 мм, момент 1,8 Н·м.
  // Минимум сечения не указан, поэтому диапазоны не заполняются.
  const iem = {
    id:'Acti9 iEM 3xxx', brand:'Schneider Electric', normative:true,
    doc:'https://www.productinfo.schneider-electric.com/iem3100_iem3200_iem3300/iem3100_iem3200_iem3300-series_user-manual/iEM3100_iEM3200_iEM3300%20series_User%20Manual/English/DOCA0005EN-15.pdf',
    date:'2026-12-13',
    applies:spec => spec.kind === 'meter' && /^A9MEM3\d{3}$/.test(String(spec.sku || '')),
    note:'Руководство iEM3xxx: силовые клеммы 16 мм², 11 мм, 1,8 Н·м.',
    fields:{
      torque:1.8, stripLength:11,
      conductor:{material:'copper', rigid:null, flexible:null, ferrule:null, perTerminal:null},
      terminalType:'винтовая', standard:'IEC 62053-21',
    },
  };
  const groupPassports = Object.freeze([
    s200, s200Large, iem,
    ic60('Acti9 iC60N до 25 A', 25, 2, [1, 25], [1, 16]),
    ic60('Acti9 iC60N 32–63 A', 63, 3.5, [1, 35], [1, 25]),
    dekraft, iek,
  ]);
  // Групповой паспорт дополняет карточку. Уже подтверждённое поле артикула
  // сильнее: карточка (`spec`) перекрывает значения группы.
  for (const [key, spec] of Object.entries(devices)) {
    if (!spec.sku) continue;
    const group = groupPassports.find(item => item.brand === spec.brand && item.applies(spec));
    if (!group) continue;
    const conductor = group.fields.conductor || {};
    const exact = group.ratingFields ? group.ratingFields(spec) : {};
    devices[key] = {...group.fields, ...exact, ...spec,
      terminalSections:spec.terminalSections || (conductor.rigid || conductor.flexible
        ? {rigid:conductor.rigid, flexible:conductor.flexible, ferrule:conductor.ferrule,
          ferruleDouble:conductor.ferruleDouble ?? null,
          ...(conductor.twin ? {twin:{rigid:conductor.twin.rigid,
            flexible:conductor.twin.flexible}} : {})} : undefined),
      terminalMaterial:spec.terminalMaterial ?? conductor.material,
      conductorsPerTerminal:spec.conductorsPerTerminal ?? conductor.perTerminal,
      passportSource:spec.passportSource || group.doc,
      passportDate:spec.passportDate || group.date,
      passportGroup:spec.passportGroup || group.id,
      passportNote:spec.passportNote || group.note};
  }

  // Инженерные поля: только то, что есть в документе производителя.
  // Icn берётся из карточки, если отключающая способность указана в названии
  // или характеристике. Остальные поля остаются пустыми, а не заполняются
  // типовыми числами: пустое поле честно означает «нет данных».
  const kA = text => {
    const match = /(\d+(?:[.,]\d+)?)\s*(?:кА|kA)/i.exec(String(text || ''));
    return match ? Number(match[1].replace(',', '.')) : null;
  };
  const pick = (object, path) => path.split('.').reduce(
    (value, key) => (value === null || value === undefined ? null : value[key]), object);

  function engineeringOf(part) {
    const spec = devices[part];
    if (!spec) return null;
    const stated = kA(spec.name) || kA(spec.rating) || null;
    const broken = spec.breaking || null;
    const icn = broken?.icn?.value ?? (Number.isFinite(stated) ? stated : null);
    const dims = {width:Number(spec.widthMm) || null, height:spec.dims?.height ?? null,
      depth:spec.dims?.depth ?? null};
    const contacts = Array.isArray(spec.contacts) && spec.contacts.length ? spec.contacts : null;
    return {
      icn, icu:broken?.icu?.value ?? spec.icu ?? null, ics:broken?.ics?.value ?? spec.ics ?? null,
      i2t:spec.i2t ?? null,
      losses:spec.losses ?? null, lossesNote:spec.lossesNote ?? null, dims,
      // Ширина в модулях — посадочное место, не паспортный габарит.
      passportWidth:spec.passportSource ? (spec.dims?.width ?? (Number(spec.widthMm) || null)) : null,
      terminalSection:spec.terminalSection ?? spec.terminalSections?.rigid?.[1] ?? null,
      terminalSections:spec.terminalSections ?? null,
      terminalMaterial:spec.terminalMaterial ?? null,
      conductorsPerTerminal:spec.conductorsPerTerminal ?? null,
      stripLength:spec.stripLength ?? null, terminalType:spec.terminalType ?? null,
      busbar:spec.busbar ?? null, temperatures:spec.temperatures ?? null,
      torque:spec.torque ?? null, torqueRange:spec.torqueRange ?? null, standard:spec.standard ?? null,
      breaking:broken, contacts, image:spec.image || null, source:spec.source || '',
      status:spec.status || 'template',
      brand:spec.brand || '', sku:spec.sku || '',
      mountingGap:spec.mountingGap ?? null,
      characteristics:spec.characteristics ?? null,
      provenance:spec.passportSource
        ? {source:spec.passportSource, date:spec.passportDate || null, doc:spec.source || ''}
        : {source:spec.source || '', date:spec.checked || null, doc:spec.source || ''},
    };
  }

  // Состояние одного паспортного поля: confirmed, na или missing.
  function passportShape(data) {
    return {dims:{...data.dims, width:data.passportWidth ?? null},
      torque:data.torque, stripLength:data.stripLength,
      terminalType:data.terminalType, busbar:data.busbar, temperatures:data.temperatures,
      losses:data.losses, breaking:data.breaking,
      conductor:{material:data.terminalMaterial, rigid:data.terminalSections?.rigid || null,
        flexible:data.terminalSections?.flexible || null,
        ferrule:data.terminalSections?.ferrule || null,
        ferruleDouble:data.terminalSections?.ferruleDouble || null,
        twinRigid:data.terminalSections?.twin?.rigid || null,
        twinFlexible:data.terminalSections?.twin?.flexible || null,
        perTerminal:data.conductorsPerTerminal}};
  }

  function fieldState(part, path) {
    const data = engineeringOf(part);
    if (!data) return 'missing';
    const value = pick(passportShape(data), path);
    if (value === NA) return 'na';
    if (value === null || value === undefined || value === '') return 'missing';
    if (Array.isArray(value)) return value.every(item => item !== null && item !== undefined) ? 'confirmed' : 'missing';
    return 'confirmed';
  }

  // Паспорт позиции списком: значение, состояние и источник для панели и экспорта.
  function passportOf(part) {
    const data = engineeringOf(part);
    if (!data) return null;
    const spec = devices[part] || {};
    const flat = passportShape(data);
    const fields = PASSPORT_FIELDS.map(([path, label]) => {
      const value = pick(flat, path);
      const state = fieldState(part, path);
      return {path, label, value:state === 'confirmed' ? value : null, state};
    });
    const unconfirmed = fields.filter(field => field.state === 'missing').map(field => field.label);
    const applicable = fields.filter(field => field.state !== 'na');
    return {fields, unconfirmed,
      confirmed:applicable.filter(field => field.state === 'confirmed').length,
      total:applicable.length,
      percent:applicable.length ? Math.round(applicable.filter(field => field.state === 'confirmed').length / applicable.length * 100) : 0,
      source:spec.passportSource || spec.source || '', date:spec.passportDate || spec.checked || null,
      brand:spec.brand || '', sku:spec.sku || '', doc:spec.passportSource || ''};
  }

  // Фильтры каталога: показывают только позиции с подтверждёнными полями.
  function filterDevices(options = {}) {
    return Object.entries(devices).filter(([, spec]) => {
      const data = engineeringOf(Object.keys(devices).find(key => devices[key] === spec));
      if (!data) return false;
      if (options.complete && !(data.icn && data.dims.height && data.dims.depth && data.torque && data.terminalSection)) return false;
      if (options.dims && !(data.dims.height && data.dims.depth)) return false;
      if (options.contacts && !data.contacts) return false;
      if (options.image && !data.image) return false;
      if (options.sc && !data.icn) return false;
      if (options.thermal && !data.losses) return false;
      return true;
    }).map(([key]) => key);
  }

  // Покрытие паспортных полей: сколько позиций имеют значение и источник.
  function passportStats() {
    const keys = Object.keys(devices);
    const fields = ['icn','icu','ics','i2t','losses','torque','terminalSection','image','contacts'];
    const result = {total:keys.length, fields:{}, sourced:0};
    for (const field of fields) {
      const rows = keys.map(key => engineeringOf(key)).filter(data =>
        field === 'image' ? data.image : field === 'contacts' ? data.contacts
          : field === 'torque' ? data.torque : data[field] !== null && data[field] !== undefined);
      result.fields[field] = rows.length;
    }
    result.sourced = keys.filter(key => {
      const spec = devices[key];
      return !!spec.passportSource;
    }).length;
    result.dims = keys.filter(key => {
      const data = engineeringOf(key);
      return data.dims.height && data.dims.depth;
    }).length;
    return result;
  }

  function fieldStats() {
    const keys = Object.keys(devices);
    const count = test => keys.filter(key => test(engineeringOf(key))).length;
    return {total:keys.length,
      complete:count(data => data.icn && data.dims.height && data.dims.depth && data.torque && data.terminalSection),
      dims:count(data => data.dims.height && data.dims.depth),
      contacts:count(data => data.contacts), image:count(data => data.image),
      sc:count(data => data.icn), thermal:count(data => data.losses)};
  }

  function enclosure(name, brand, sku, rows, source, dimensionsMm) {
    const physical = dimensionsMm ? {dimensionsMm:Object.freeze(dimensionsMm)} : {};
    return Object.freeze({name, brand, sku, rows:Object.freeze(rows), source, checked:'2026-12-08', ...physical});
  }

  const dekraftSheet = [
    ['ЩРВ-9',30106,[9],280,280],['ЩРВ-12',30101,[12],380,280],['ЩРВ-15',30107,[15],380,280],
    ['ЩРВ-18',30104,[9,9],280,430],['ЩРВ-24',30102,[12,12],330,430],['ЩРВ-36',30103,[12,12,12],330,550],
    ['ЩРВ-45',30108,[15,15,15],380,550],['ЩРВ-48',30105,[12,12,12,12],330,710],
    ['ЩРВ-54',30109,[18,18,18],430,550],
    ['ЩРН-9',30201,[9],250,250],['ЩРН-12',30202,[12],300,250],['ЩРН-15',30206,[15],350,250],
    ['ЩРН-18',30207,[9,9],250,400],['ЩРН-18М',30213,[18],400,250],['ЩРН-24',30203,[12,12],300,400],
    ['ЩРН-30',30214,[15,15],350,400],['ЩРН-36',30204,[12,12,12],300,520],
    ['ЩРН-45',30210,[15,15,15],350,520],['ЩРН-48',30205,[12,12,12,12],300,680],
    ['ЩРН-54',30211,[18,18,18],400,520],['ЩРН-60',30208,[15,15,15,15],350,680],
    ['ЩРН-12-IP54',30250,[12],300,250],['ЩРН-24-IP54',30251,[12,12],300,400],
  ];
  const dekraftEnclosures = Object.fromEntries(dekraftSheet.map(([name,code,rows,width,height]) => {
    const sku = code + 'DEK';
    const source = 'https://www.dek.ru/all-products/shchitovoe-oborudovanie-i-aksessuary/korpusa-shchitov-raspredelitelnie-navesnie-vstraivaemie-shchrn-shchrv';
    return ['dek' + sku,enclosure(name,'DEKraft',sku,rows,source,{width,height,depth:120})];
  }));
  const ekfEnclosures = Object.fromEntries([2,3,4].map(count => {
    const code = count + 'x12';
    return ['ekfUnix' + code,enclosure('Unix ' + count + '×12','EKF','ux-' + code + '-n',Array(count).fill(12),
      'https://api.ekfgroup.com/storage/lsJYBJZ6Te0HioHxjY6Ow0xm1C43HlY4TiDUSPea.pdf#page=5')];
  }));
  const enclosures = Object.freeze({
    seMIP22212:enclosure('Mini Pragma 2×12','Schneider Electric','MIP22212',[12,12],
      'https://www.se.com/ph/en/product/MIP22212/mini-pragma-recessed-enclosure-2-x-12-modules-plain-door/'),
    abbMistral41:enclosure('MISTRAL41 2×12','ABB','1SLM004100A1205',[12,12],
      'https://library.e.abb.com/public/735f81bbf22f47a28413c7a392a2c7d0/A_ELSB_Cat_2022_23_Consumer%20units.pdf#page=40'),
    iekPrime24:enclosure('PRIME ЩРН-П-24','IEK','MKP82-N-24-41-10',[12,12],
      'https://www.iek.ru/upload/pictures/katalogi/metallicheskie-obolochki-i-plastikovye-boksy.pdf#page=19'),
    hagerVU36NC:enclosure('Volta 3×12','Hager','VU36NC',[12,12,12],
      'https://assets.hager.com/step-content/P/PDS_789307750101DE/Document/std.lang.all/VU36NC_0101_de-DE.pdf#page=1'),
    ...dekraftEnclosures,
    ...ekfEnclosures,
  });

  // Потребители: типовые проектные данные. Это не характеристики производителя,
  // а стартовые значения для расчёта. Проектировщик меняет мощность по паспорту прибора.
  const consumers = Object.freeze([
    ['lighting','Освещение',800,1],['socket','Розеточная группа',1600,1],
    ['stove','Электроплита',7000,1],['oven','Духовой шкаф',3500,1],
    ['cooktop','Варочная панель',7000,1],['washer','Стиральная машина',2200,1],
    ['dishwasher','Посудомоечная машина',2200,1],['waterHeater','Водонагреватель',2000,1],
    ['airCon','Кондиционер',2500,1],['fridge','Холодильник',300,1],
    ['boiler','Электрический котёл',12000,3],['floorHeat','Тёплый пол',1800,1],
    ['pump','Насос',1100,1],['vent','Вентиляция',500,1],
    ['motor','Электродвигатель',4000,3],['evCharger','Зарядная станция',7400,3],
    ['garage','Гараж',3000,1],['bath','Баня',5000,1],
    ['streetLight','Уличное освещение',1200,1],['subBoard','Дополнительный щит',8000,3],
    ['custom','Произвольный потребитель',1000,1],
  ].map(([id,name,power,phases]) => Object.freeze({id,name,power,phases,voltage:phases===3?400:230,demand:1})));

  // Пользовательское оборудование: та же структура, что у каталожного.
  // Обязательны тип, название и число модулей; остальное — по паспорту изделия.
  function registerUser(raw) {
    if (!raw || typeof raw !== 'object') throw Error('Оборудование: нужен объект.');
    const kind = String(raw.kind || '');
    if (!kinds[kind] && !customKinds[kind]) throw Error('Неизвестный тип: ' + kind + '.');
    const width = Math.max(1, Math.min(12, Math.round(Number(raw.width) || 1)));
    const name = String(raw.name || '').trim().slice(0, 80);
    if (!name) throw Error('Укажите название оборудования.');
    const pins = Math.max(2, Math.min(16, Math.round(Number(raw.pins) || 2)));
    const rating = String(raw.rating || '').trim().slice(0, 40);
    const id = 'user-' + (raw.id || (kind + '-' + name.toLowerCase().replace(/[^a-zа-я0-9]+/gi, '-')).slice(0, 40));
    devices[id] = {
      ...(kinds[kind] || customKinds[kind]), kind, width, name, rating,
      brand:String(raw.brand || 'Своё оборудование').slice(0, 40),
      sku:String(raw.sku || '').slice(0, 40),
      source:String(raw.source || '').slice(0, 300),
      widthMm:Number(raw.widthMm) || Number((width * 17.5).toFixed(1)),
      maxSection:Number.isFinite(Number(raw.maxSection)) ? Number(raw.maxSection) : undefined,
      image:String(raw.image || '').slice(0, 300),
      status:raw.status === 'documented' ? 'documented' : 'user',
      pins:Array.from({length:pins}, (_, index) => 'P' + (index + 1)),
      pinStatus:'schematic',
    };
    return id;
  }

  return Object.freeze({devices,enclosures,kinds,customKinds,consumers,registerUser,
    engineeringOf,filterDevices,fieldStats,passportStats,
    passportOf,fieldState,skuPassports,groupDocs,PASSPORT_FIELDS,NA});
})();

if (typeof module !== 'undefined') module.exports = StudioCatalog;
