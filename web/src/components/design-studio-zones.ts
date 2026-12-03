import {DESIGN_ZONES,type DesignZone} from './design-zone-styles';

export const draggableZones:DesignZone[]=[...DESIGN_ZONES];
export const movementLimit=(id:DesignZone)=>['runButton','corelButton','downloadButton'].includes(id)?80:160;
export const zoneNames:Record<DesignZone,string>={header:'Üst menü',parts:'Parça paneli',canvas:'Çalışma alanı',material:'Malzeme ve ayarlar',actions:'Alt işlem çubuğu',runButton:'Yerleştir butonu',corelButton:'CorelDRAW butonu',downloadButton:'DXF indir butonu',brand:'Marka alanı',projectBar:'Proje menüsü',partsList:'Parça listesi',canvasHeading:'Çalışma başlığı',rotationSettings:'Dönüş ayarları',materialSettings:'Malzeme ayarları',runControls:'Yerleştirme işlemleri',exportActions:'Dışa aktarma alanı',projectStatus:'Kayıt durumu',partsTitle:'Parça paneli başlığı'};
