// Modal "Sugerir corrección" del perfil de lugar (modalSugerenciaLugar en perfilLugar.html).
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { fonts } from '../../theme/tokens';
import { enviarSugerenciaLugar } from './api';
import type { LugarDetail } from './types';

const CATEGORIAS = [
  { value: 'horario', label: 'Horario' },
  { value: 'precio', label: 'Precio' },
  { value: 'descripcion', label: 'Descripción' },
  { value: 'direccion', label: 'Dirección' },
  { value: 'telefono', label: 'Teléfono' },
  { value: 'otro', label: 'Otro' },
];

type Estado = { texto: string; tipo: 'info' | 'error' | 'success' } | null;

type Props = {
  visible: boolean;
  lugar: Pick<LugarDetail, 'id' | 'nombre' | 'municipio'> | null;
  onClose: () => void;
};

export function SugerenciaLugarModal({ visible, lugar, onClose }: Props) {
  const [categoria, setCategoria] = useState('horario');
  const [valorActual, setValorActual] = useState('');
  const [valorSugerido, setValorSugerido] = useState('');
  const [comentario, setComentario] = useState('');
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [telefono, setTelefono] = useState('');
  const [estado, setEstado] = useState<Estado>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (visible) setEstado(null);
  }, [visible]);

  const reset = () => {
    setCategoria('horario');
    setValorActual('');
    setValorSugerido('');
    setComentario('');
    setNombre('');
    setEmail('');
    setTelefono('');
  };

  const enviar = async () => {
    if (enviando) return;
    if (!lugar?.id) {
      setEstado({ texto: 'No pudimos identificar este lugar para guardar la sugerencia.', tipo: 'error' });
      return;
    }
    const comentarioLimpio = comentario.trim();
    const emailLimpio = email.trim().toLowerCase();
    if (comentarioLimpio.length < 8) {
      setEstado({ texto: 'Escribe más detalle en el comentario (mínimo 8 caracteres).', tipo: 'error' });
      return;
    }
    if (emailLimpio && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpio)) {
      setEstado({ texto: 'El email no parece válido.', tipo: 'error' });
      return;
    }
    setEnviando(true);
    setEstado({ texto: 'Enviando sugerencia...', tipo: 'info' });
    const ok = await enviarSugerenciaLugar({
      lugar,
      categoria: categoria || 'otro',
      valorActual: valorActual.trim(),
      valorSugerido: valorSugerido.trim(),
      comentario: comentarioLimpio,
      nombreContacto: nombre.trim(),
      emailContacto: emailLimpio,
      telefonoContacto: telefono.trim(),
    });
    setEnviando(false);
    if (!ok) {
      setEstado({ texto: 'No pudimos guardar la sugerencia. Inténtalo de nuevo.', tipo: 'error' });
      return;
    }
    setEstado({ texto: 'Gracias. Tu sugerencia fue enviada correctamente.', tipo: 'success' });
    reset();
    setTimeout(() => {
      onClose();
      setEstado(null);
    }, 1200);
  };

  const colorEstado = estado?.tipo === 'error' ? '#dc2626' : estado?.tipo === 'success' ? '#059669' : '#374151';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fondo}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.caja}>
          <View style={styles.cabeza}>
            <Text style={styles.titulo}>Sugerir corrección</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Cerrar">
              <Text style={styles.cerrar}>×</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <Text style={styles.ayuda}>Cuéntanos qué dato está incorrecto y qué valor debería tener.</Text>

            <Text style={styles.label}>Tipo de corrección</Text>
            <View style={styles.opciones}>
              {CATEGORIAS.map((c) => {
                const on = categoria === c.value;
                return (
                  <Pressable key={c.value} style={[styles.opcion, on ? styles.opcionOn : null]} onPress={() => setCategoria(c.value)}>
                    <Text style={[styles.opcionText, on ? styles.opcionTextOn : null]}>{c.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Valor actual (opcional)</Text>
            <TextInput style={styles.input} value={valorActual} onChangeText={setValorActual} />

            <Text style={styles.label}>Valor sugerido (opcional)</Text>
            <TextInput style={styles.input} value={valorSugerido} onChangeText={setValorSugerido} />

            <Text style={styles.label}>Comentario</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              value={comentario}
              onChangeText={setComentario}
              multiline
              numberOfLines={4}
              placeholder="Ejemplo: El horario de domingo está cerrado, no abre 24h."
              placeholderTextColor="#9ca3af"
              textAlignVertical="top"
            />

            <Text style={styles.label}>Nombre (opcional)</Text>
            <TextInput style={styles.input} value={nombre} onChangeText={setNombre} />

            <Text style={styles.label}>Email (opcional)</Text>
            <TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />

            <Text style={styles.label}>Teléfono (opcional)</Text>
            <TextInput style={styles.input} value={telefono} onChangeText={setTelefono} keyboardType="phone-pad" />

            {estado ? <Text style={[styles.estado, { color: colorEstado }]}>{estado.texto}</Text> : null}

            <View style={styles.botones}>
              <Pressable style={styles.btnCancelar} onPress={onClose}>
                <Text style={styles.btnCancelarText}>Cancelar</Text>
              </Pressable>
              <Pressable style={[styles.btnEnviar, enviando ? { opacity: 0.6 } : null]} disabled={enviando} onPress={() => void enviar()}>
                <Text style={styles.btnEnviarText}>Enviar sugerencia</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  caja: {
    width: '100%',
    maxWidth: 448,
    maxHeight: '90%',
    borderRadius: 12,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  cabeza: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  titulo: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: '#0c4a6e',
  },
  cerrar: {
    fontSize: 26,
    lineHeight: 26,
    color: '#6b7280',
  },
  form: {
    padding: 16,
    gap: 6,
  },
  ayuda: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#4b5563',
    marginBottom: 6,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: '#374151',
    marginTop: 6,
  },
  opciones: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  opcion: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  opcionOn: {
    borderColor: '#0284c7',
    backgroundColor: '#e0f2fe',
  },
  opcionText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: '#374151',
  },
  opcionTextOn: {
    color: '#075985',
    fontFamily: fonts.medium,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: '#111827',
  },
  textarea: {
    minHeight: 96,
  },
  estado: {
    fontFamily: fonts.regular,
    fontSize: 14,
    marginTop: 6,
  },
  botones: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingTop: 8,
  },
  btnCancelar: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  btnCancelarText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: '#374151',
  },
  btnEnviar: {
    backgroundColor: '#0284c7',
    borderRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  btnEnviarText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: '#fff',
  },
});
