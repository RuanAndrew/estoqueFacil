import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator } from 'react-native'

import { Text, View } from '@/components/Themed'
import { listCategories, type Category } from '@/features/categories/api'
import {
  getProduct,
  productErrorMessage,
  updateProduct,
  type ProductRow,
  type ProductValues,
} from '@/features/products/api'
import { ProductForm } from '@/features/products/ProductForm'

type Loaded = { product: ProductRow | null; categories: Category[] }

export default function EditProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const [data, setData] = useState<Loaded | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([getProduct(id), listCategories()])
      .then(([product, categories]) => {
        if (!cancelled) setData({ product, categories })
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  async function handleSubmit(values: ProductValues): Promise<string | null> {
    try {
      await updateProduct(id, values)
      router.back()
      return null
    } catch (e) {
      return productErrorMessage(e)
    }
  }

  if (loadFailed || (data && !data.product)) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Text style={{ textAlign: 'center' }}>
          {loadFailed ? 'Não foi possível carregar o produto.' : 'Produto não encontrado.'}
        </Text>
      </View>
    )
  }
  if (!data?.product) return <ActivityIndicator style={{ marginTop: 32 }} />

  return (
    <View style={{ flex: 1 }}>
      <ProductForm
        mode="edit"
        categories={data.categories}
        initial={data.product}
        onSubmit={handleSubmit}
      />
    </View>
  )
}
