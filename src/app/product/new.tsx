import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator } from 'react-native'

import { Text, View } from '@/components/Themed'
import { listCategories, type Category } from '@/features/categories/api'
import { createProduct, productErrorMessage, type ProductValues } from '@/features/products/api'
import { ProductForm } from '@/features/products/ProductForm'

export default function NewProductScreen() {
  const router = useRouter()
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    listCategories()
      .then((data) => {
        if (!cancelled) setCategories(data)
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleSubmit(values: ProductValues): Promise<string | null> {
    try {
      await createProduct(values)
      router.back()
      return null
    } catch (e) {
      return productErrorMessage(e)
    }
  }

  if (loadFailed) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Text style={{ textAlign: 'center' }}>Não foi possível carregar as categorias.</Text>
      </View>
    )
  }
  if (!categories) return <ActivityIndicator style={{ marginTop: 32 }} />

  return (
    <View style={{ flex: 1 }}>
      <ProductForm mode="create" categories={categories} onSubmit={handleSubmit} />
    </View>
  )
}
