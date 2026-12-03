import { Feather } from '@expo/vector-icons';
import React from 'react';
import { C } from '../../constants/colors';

export type AppIconName = React.ComponentProps<typeof Feather>['name'];

interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
}

export function AppIcon({ name, size = 18, color = C.ink }: AppIconProps) {
  return <Feather name={name} size={size} color={color} />;
}

/**
 * Mapeia categorias e nomes de serviços técnicos para ícones vetoriais uniformes,
 * substituindo emojis nativos que variam entre dispositivos.
 */
export function resolveCategoryIconName(categoryOrIcon?: string, serviceName?: string): AppIconName {
  const combined = `${categoryOrIcon || ''} ${serviceName || ''}`.toLowerCase();

  if (combined.includes('cftv') || combined.includes('câm') || combined.includes('cam') || combined.includes('dvr') || combined.includes('nvr') || combined.includes('video')) {
    return 'video';
  }
  if (combined.includes('rede') || combined.includes('wifi') || combined.includes('wi-fi') || combined.includes('roteador') || combined.includes('switch')) {
    return 'wifi';
  }
  if (combined.includes('autom') || combined.includes('hub') || combined.includes('central') || combined.includes('home') || combined.includes('casa')) {
    return 'cpu';
  }
  if (combined.includes('elét') || combined.includes('elet') || combined.includes('tomada') || combined.includes('quadro') || combined.includes('disjuntor') || combined.includes('⚡')) {
    return 'zap';
  }
  if (combined.includes('fechadura') || combined.includes('interfone') || combined.includes('segur')) {
    return 'lock';
  }
  if (combined.includes('visita') || combined.includes('diagn') || combined.includes('manut')) {
    return 'tool';
  }
  return 'layers';
}

export function CategoryVectorIcon({
  categoryOrIcon,
  serviceName,
  size = 18,
  color = C.blue,
}: {
  categoryOrIcon?: string;
  serviceName?: string;
  size?: number;
  color?: string;
}) {
  const iconName = resolveCategoryIconName(categoryOrIcon, serviceName);
  return <Feather name={iconName} size={size} color={color} />;
}
